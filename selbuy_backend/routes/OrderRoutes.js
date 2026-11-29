const express = require("express");
const { normalizePhone, isUuid } = require("../validators/common");
const { attachSellerContacts } = require("../services/contactSharing");
const supabase = require("../config/supabase");
const { protect, restrictTo, requirePermission } = require("../middleware/auth");
const { logActivity } = require("../services/ActivityService");
const recommendationService = require("../services/recommendationService");

const router = express.Router();

router.use(protect, restrictTo("buyer"));

function normalizeOrder(order) {
  if (!order) return order;
  return {
    ...order,
    status: String(order.status || "pending").toLowerCase(),
    shipping_name: order.customer_name || order.shipping_name || "",
    shipping_phone: order.customer_phone || order.shipping_phone || "",
    items: (order.items || []).map((item) => ({
      ...item,
      title: item.product_name || item.title || "",
      image: item.product_image || item.image || "",
    })),
    status_history: order.status_history || order.order_timeline || [],
  };
}

async function rollbackCreatedOrder(orderId) {
  for (const table of ["order_timeline", "order_items", "orders"]) {
    const { error } = await supabase.from(table).delete().eq(
      table === "orders" ? "id" : "order_id",
      orderId
    );
    if (error) throw new Error(`Could not roll back ${table}: ${error.message}`);
  }
}

async function placeOrderWithExistingSchema(req, { address, phone, city, paymentMethod }) {
  const { data: cartRows, error: cartError } = await supabase
    .from("cart")
    .select("id, product_id, qty")
    .eq("user_id", req.user.id);
  if (cartError) throw cartError;

  const productIds = [...new Set((cartRows || []).map((row) => row.product_id))];
  const { data: products, error: productsError } = productIds.length
    ? await supabase
      .from("products")
      .select("id, title, price, status, is_auction, images, seller_id")
      .in("id", productIds)
    : { data: [], error: null };
  if (productsError) throw productsError;
  const productsById = new Map((products || []).map((product) => [String(product.id), product]));
  const rows = (cartRows || []).map((row) => ({
    ...row,
    product: productsById.get(String(row.product_id)),
  }));
  if (!rows.length) throw new Error("Your cart is empty");
  for (const row of rows) {
    const product = row.product;
    if (!product || product.status !== "active" || product.is_auction) {
      throw new Error("One or more cart items are unavailable");
    }
    const quantity = Number(row.qty);
    if (!Number.isInteger(quantity) || quantity < 1 || quantity > 99) {
      throw new Error("One or more cart quantities are invalid");
    }
    if (!Number.isFinite(Number(product.price)) || Number(product.price) <= 0) {
      throw new Error("One or more cart prices are invalid");
    }
  }

  const total = rows.reduce(
    (sum, row) => sum + Number(row.product.price) * Number(row.qty),
    0
  );
  const orderBase = {
    buyer_id: req.user.id,
    customer_name: req.user.name || "Buyer",
    customer_email: req.user.email || "",
    customer_phone: phone,
    total_amount: total,
    status: "Pending",
    payment_status: "Pending",
    shipping_address: address,
    notes: `Payment method: ${paymentMethod === "bank_transfer" ? "Bank transfer (manual confirmation)" : "Cash on delivery"}`,
  };

  let { data: order, error: orderError } = await supabase
    .from("orders")
    .insert({
      ...orderBase,
      payment_method: paymentMethod,
      shipping_city: city || null,
    })
    .select("*")
    .single();

  if (orderError?.code === "PGRST204" || orderError?.code === "42703") {
    ({ data: order, error: orderError } = await supabase
      .from("orders")
      .insert(orderBase)
      .select("*")
      .single());
  }
  if (orderError) throw orderError;

  const itemRows = rows.map((row) => ({
    order_id: order.id,
    product_id: row.product_id,
    product_name: row.product.title || "Product",
    product_image: row.product.images?.[0] || "",
    quantity: Number(row.qty),
    price: Number(row.product.price),
  }));

  let { data: createdItems, error: itemError } = await supabase
    .from("order_items")
    .insert(itemRows.map((item, index) => ({
      ...item,
      seller_id: rows[index].product.seller_id || null,
      seller_order_status: "pending",
    })))
    .select("*");
  if (itemError?.code === "PGRST204" || itemError?.code === "42703") {
    ({ data: createdItems, error: itemError } = await supabase
      .from("order_items")
      .insert(itemRows)
      .select("*"));
  }
  if (itemError) {
    try {
      await rollbackCreatedOrder(order.id);
    } catch (rollbackError) {
      console.error("Order rollback failed after item insert error:", rollbackError.message);
    }
    throw itemError;
  }

  const { error: timelineError } = await supabase.from("order_timeline").insert({
    order_id: order.id,
    status: "Pending",
    note: "Order placed",
  });
  if (timelineError) {
    try {
      await rollbackCreatedOrder(order.id);
    } catch (rollbackError) {
      console.error("Order rollback failed after timeline insert error:", rollbackError.message);
    }
    throw timelineError;
  }

  const { error: cartDeleteError } = await supabase
    .from("cart")
    .delete()
    .eq("user_id", req.user.id);
  if (cartDeleteError) {
    try {
      await rollbackCreatedOrder(order.id);
    } catch (rollbackError) {
      console.error("Order rollback failed after cart deletion error:", rollbackError.message);
    }
    throw cartDeleteError;
  }

  return normalizeOrder({ ...order, items: createdItems || [] });
}

async function fetchOrderById(orderId, buyerId) {
  const { data, error } = await supabase
    .from("orders")
    .select("*, items:order_items(*), order_timeline(*)")
    .eq("id", orderId)
    .eq("buyer_id", buyerId)
    .maybeSingle();
  if (error) throw error;
  if (!data) return null;
  const [order] = await attachSellerContacts([normalizeOrder(data)]);
  return order;
}

router.post("/", requirePermission("orders", "add"), async (req, res) => {
  try {
    const { shipping = {}, payment_method: paymentMethod = "cod" } = req.body || {};
    const address = String(req.body?.shipping_address || shipping.address || "").trim();
    const phone = String(req.body?.phone || shipping.phone || "").trim();
    const city = String(req.body?.shipping_city || shipping.city || "").trim();
    const buyNowProductId = req.body?.buy_now_product_id || null;

    if (address.length < 8 || address.length > 500) {
      return res.status(400).json({ success: false, message: "Enter a valid shipping address" });
    }
    if (!normalizePhone(phone)) {
      return res.status(400).json({ success: false, message: "Enter a valid phone number, e.g. 03001234567 or +923001234567" });
    }
    if (city.length > 80) {
      return res.status(400).json({ success: false, message: "City must be 80 characters or fewer" });
    }
    if (!["cod", "bank_transfer"].includes(paymentMethod)) {
      return res.status(400).json({ success: false, message: "Unsupported payment method" });
    }

    if (buyNowProductId && !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(String(buyNowProductId))) {
      return res.status(400).json({ success: false, message: "Invalid product for Buy Now" });
    }

    let order;
    const orderParams = {
      p_user_id: req.user.id,
      p_user_name: req.user.name || "",
      p_user_email: req.user.email || "",
      p_shipping_address: address,
      p_shipping_phone: phone,
      p_shipping_city: city,
      p_payment_method: paymentMethod,
    };
    const { data: orderId, error: rpcError } = buyNowProductId
      ? await supabase.rpc("place_marketplace_buy_now_order", {
        ...orderParams,
        p_product_id: buyNowProductId,
      })
      : await supabase.rpc("place_marketplace_order", orderParams);
    if (rpcError && ["PGRST202", "42883"].includes(rpcError.code)) {
      if (buyNowProductId) {
        return res.status(503).json({
          success: false,
          message: "Buy Now checkout requires migrations 004_marketplace_checkout_and_seller_types.sql and 005_buy_now_checkout.sql, applied in order.",
        });
      }
      order = await placeOrderWithExistingSchema(req, {
        address,
        phone,
        city,
        paymentMethod,
      });
    } else if (rpcError) {
      const message = String(rpcError.message || "");
      const status = /empty|unavailable|stock|exceed/i.test(message) ? 409 : 500;
      return res.status(status).json({
        success: false,
        message: status === 409 ? message : "Unable to place order",
      });
    } else {
      order = await fetchOrderById(orderId, req.user.id);
    }
    if (!order) throw new Error("Order was placed but could not be retrieved");

    try {
      await logActivity({
        userId: req.user.id,
        type: "purchase",
        metadata: { order_id: order.id, total: order.total_amount },
      });
    } catch (activityError) {
      console.error("Order activity could not be recorded:", activityError.message);
    }
    for (const item of order.items || []) {
      try {
        await recommendationService.trackActivity({
          userId: req.user.id,
          productId: item.product_id,
          eventType: "purchase",
        });
      } catch (signalError) {
        console.error(`Purchase interaction for product ${item.product_id} could not be recorded:`, signalError.message);
      }
    }
    return res.status(201).json({ success: true, order, data: order });
  } catch (error) {
    console.error("Order creation failed:", error.message);
    const status = /empty|unavailable|quantity|price|stock|exceed/i.test(error.message) ? 409 : 500;
    return res.status(status).json({
      success: false,
      message: status === 409 ? error.message : "Unable to place order",
    });
  }
});

router.get("/my", requirePermission("orders", "view"), async (req, res) => {
  try {
    const { data, error } = await supabase
      .from("orders")
      .select("*, items:order_items(*), order_timeline(*)")
      .eq("buyer_id", req.user.id)
      .order("created_at", { ascending: false });
    if (error) throw error;
    const orders = await attachSellerContacts((data || []).map(normalizeOrder));
    return res.json({ success: true, orders, data: orders });
  } catch (error) {
    console.error("Order history failed:", error.message);
    return res.status(500).json({ success: false, message: "Unable to load order history" });
  }
});

router.post("/:id/cancel", requirePermission("orders", "edit"), async (req, res) => {
  if (!isUuid(req.params.id)) {
    return res.status(400).json({ success: false, message: "Invalid order id" });
  }
  try {
    const { data: orderId, error } = await supabase.rpc("cancel_marketplace_order", {
      p_order_id: req.params.id,
      p_actor_id: req.user.id,
    });
    if (error && ["PGRST202", "42883"].includes(error.code)) {
      const { data: order, error: lookupError } = await supabase
        .from("orders")
        .select("id, status")
        .eq("id", req.params.id)
        .eq("buyer_id", req.user.id)
        .maybeSingle();
      if (lookupError) throw lookupError;
      if (!order) return res.status(404).json({ success: false, message: "Order not found" });
      if (!["pending", "confirmed", "processing"].includes(String(order.status).toLowerCase())) {
        return res.status(409).json({ success: false, message: "This order can no longer be cancelled" });
      }
      const { error: updateError } = await supabase
        .from("orders")
        .update({ status: "Cancelled", payment_status: "Cancelled", updated_at: new Date().toISOString() })
        .eq("id", order.id)
        .eq("buyer_id", req.user.id);
      if (updateError) throw updateError;
      const { error: timelineError } = await supabase.from("order_timeline").insert({
        order_id: order.id,
        status: "Cancelled",
        note: "Cancelled by buyer",
      });
      if (timelineError) console.error("Order cancellation timeline insert failed:", timelineError.message);
      const data = await fetchOrderById(order.id, req.user.id);
      return res.json({ success: true, data });
    }
    if (error) {
      const message = String(error.message || "Unable to cancel order");
      const status = /not found/i.test(message) ? 404 : /cannot cancel|no longer be cancelled/i.test(message) ? 409 : 500;
      return res.status(status).json({
        success: false,
        message: status === 500 ? "Unable to cancel order" : message,
      });
    }

    const data = await fetchOrderById(orderId, req.user.id);
    if (!data) return res.status(404).json({ success: false, message: "Order not found" });
    return res.json({ success: true, data });
  } catch (error) {
    console.error("Buyer order cancellation failed:", error.message);
    return res.status(500).json({ success: false, message: "Unable to cancel order" });
  }
});

router.get("/:id", requirePermission("orders", "view"), async (req, res) => {
  if (!isUuid(req.params.id)) {
    return res.status(400).json({ success: false, message: "Invalid order id" });
  }
  try {
    const data = await fetchOrderById(req.params.id, req.user.id);
    if (!data) return res.status(404).json({ success: false, message: "Order not found" });
    return res.json({ success: true, data });
  } catch (error) {
    console.error("Order details lookup failed:", error.message);
    return res.status(500).json({ success: false, message: "Unable to load order details" });
  }
});

module.exports = router;
