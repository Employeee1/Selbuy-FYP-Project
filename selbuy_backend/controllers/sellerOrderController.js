const supabase = require("../config/supabase");
const { isUuid } = require("../validators/common");
const { isContactShared, isIndividualSeller, safePhone, fetchContactUsers } = require("../services/contactSharing");

const titleCaseStatus = (status) => {
  const labels = {
    pending: "Pending",
    confirmed: "Processing",
    processing: "Processing",
    shipped: "Shipped",
    delivered: "Delivered",
    cancelled: "Cancelled",
    rejected: "Rejected",
    returned: "Returned",
  };
  return labels[String(status || "").toLowerCase()] || "Pending";
};

const paymentLabel = (status) => {
  const labels = {
    paid: "Paid",
    pending: "Pending",
    awaiting_manual_confirmation: "Pending",
    failed: "Failed",
    refunded: "Refunded",
    cancelled: "Pending",
  };
  return labels[String(status || "").toLowerCase()] || "Pending";
};

async function fetchSellerOrders(sellerId) {
  const { data: products, error: productError } = await supabase
    .from("products")
    .select("id, seller_id, title, images")
    .eq("seller_id", sellerId);
  if (productError) throw productError;
  const productIds = (products || []).map((product) => product.id);
  if (!productIds.length) return [];

  let { data: items, error: itemError } = await supabase
    .from("order_items")
    .select("id, order_id, product_id, seller_order_status, rejection_reason, quantity, price, product_name, product_image")
    .in("product_id", productIds);
  if (itemError?.code === "PGRST204" || itemError?.code === "42703") {
    ({ data: items, error: itemError } = await supabase
      .from("order_items")
      .select("id, order_id, product_id, seller_order_status, quantity, price, product_name, product_image")
      .in("product_id", productIds));
  }
  if (itemError?.code === "PGRST204" || itemError?.code === "42703") {
    ({ data: items, error: itemError } = await supabase
      .from("order_items")
      .select("id, order_id, product_id, quantity, price")
      .in("product_id", productIds));
  }
  if (itemError) throw itemError;
  if (!items?.length) return [];

  const orderIds = [...new Set(items.map((item) => item.order_id))];
  // Orders, payments and status history only need the order ids, so load them together
  // (was three sequential database round trips).
  const [
    { data: orders, error: orderError },
    { data: payments, error: paymentError },
    { data: history, error: historyError },
  ] = await Promise.all([
    supabase
      .from("orders")
      .select("*")
      .in("id", orderIds)
      .order("created_at", { ascending: false }),
    supabase
      .from("payment_records")
      .select("order_id, status, payment_method, amount, created_at")
      .in("order_id", orderIds)
      .order("created_at", { ascending: false }),
    supabase
      .from("order_timeline")
      .select("order_id, status, note, created_at")
      .in("order_id", orderIds)
      .order("created_at", { ascending: true }),
  ]);
  if (orderError) throw orderError;
  if (paymentError && !["PGRST205", "42P01"].includes(paymentError.code)) throw paymentError;
  if (historyError) throw historyError;

  const userIds = [...new Set((orders || []).map((order) => order.buyer_id || order.user_id).filter(Boolean))];
  const { data: users, error: userError } = userIds.length
    // The order snapshot is authoritative for phone/address. Do not depend on
    // optional profile columns being present in older linked schemas.
    ? await supabase.from("users").select("id, name, email").in("id", userIds)
    : { data: [], error: null };
  if (userError) throw userError;

  const usersById = new Map((users || []).map((user) => [user.id, user]));
  const productsById = new Map((products || []).map((product) => [product.id, product]));
  const paymentsByOrder = new Map();
  for (const payment of payments || []) {
    if (!paymentsByOrder.has(payment.order_id)) paymentsByOrder.set(payment.order_id, payment);
  }
  const historyByOrder = new Map();
  for (const event of history || []) {
    const events = historyByOrder.get(event.order_id) || [];
    events.push({
      status: titleCaseStatus(event.status),
      date: event.created_at,
      note: event.note || undefined,
    });
    historyByOrder.set(event.order_id, events);
  }

  return (orders || []).map((order) => {
    const sellerItems = items.filter((item) => item.order_id === order.id);
    const buyerId = order.buyer_id || order.user_id;
    const buyer = usersById.get(buyerId);
    // Proposal 4.15: the buyer's phone is shown only after this seller confirms.
    const contactShared = sellerItems.length > 0 &&
      sellerItems.every((item) => isContactShared(order.status, item.seller_order_status));
    const sellerTotal = sellerItems.reduce(
      (total, item) => total + Number(item.price) * Number(item.quantity),
      0
    );
    return {
      id: order.id,
      orderNumber: `ORD-${String(order.id).slice(0, 8).toUpperCase()}`,
      customerId: buyerId,
      customerName: order.customer_name || order.shipping_name || buyer?.name || "Buyer",
      customerEmail: order.customer_email || buyer?.email || "",
      customerPhone: contactShared ? (safePhone(order.customer_phone || order.phone || "") || "") : "",
      contactShared,
      items: sellerItems.map((item) => ({
        id: item.id,
        productId: item.product_id,
        productName: item.product_name || item.title || productsById.get(item.product_id)?.title || "Product",
        productImage: item.product_image || item.image || productsById.get(item.product_id)?.images?.[0] || "",
        quantity: Number(item.quantity),
        price: Number(item.price),
      })),
      totalAmount: sellerTotal,
      status: sellerItems.length && sellerItems.every((item) => item.seller_order_status === "rejected")
        ? "Rejected"
        : ["cancelled", "returned"].includes(String(order.status).toLowerCase())
          ? titleCaseStatus(order.status)
          : titleCaseStatus(sellerItems[0]?.seller_order_status || order.status),
      paymentStatus: paymentLabel(paymentsByOrder.get(order.id)?.status || order.payment_status),
      rejectionReason: sellerItems.find((item) => item.rejection_reason)?.rejection_reason || "",
      shippingAddress: [order.shipping_address, order.shipping_city].filter(Boolean).join(", "),
      shippingCity: order.shipping_city || "",
      paymentMethod: paymentsByOrder.get(order.id)?.payment_method || order.payment_method || "",
      orderDate: order.created_at,
      updatedAt: order.updated_at || order.created_at,
      timeline: historyByOrder.get(order.id) || [{
        status: titleCaseStatus(order.status),
        date: order.created_at,
        note: "Order placed",
      }],
    };
  });
}

exports.listSellerOrders = async (req, res) => {
  try {
    const data = await fetchSellerOrders(req.user.id);
    return res.json({ success: true, data });
  } catch (error) {
    console.error("Seller orders lookup failed:", error.message);
    return res.status(500).json({ success: false, message: "Unable to load seller orders" });
  }
};

exports.updateSellerOrderStatus = async (req, res) => {
  const status = String(req.body?.status || "").toLowerCase();
  const rejectionReason = String(req.body?.rejection_reason || "").trim();
  if (!["processing", "shipped", "delivered", "rejected"].includes(status)) {
    return res.status(400).json({ success: false, message: "Invalid seller order status" });
  }
  if (status === "rejected" && (rejectionReason.length < 5 || rejectionReason.length > 1000)) {
    return res.status(400).json({ success: false, message: "Provide a rejection reason between 5 and 1000 characters" });
  }
  if (!isUuid(req.params.id)) {
    return res.status(400).json({ success: false, message: "Invalid order id" });
  }
  try {
    // Confirming an order shares an individual seller's registered phone with
    // the buyer (proposal 4.15), so a valid phone must be on their profile first.
    // Business sellers' numbers are never shown, so they are not asked for one.
    if (status === "processing" && isIndividualSeller(req.user)) {
      const sellerContact = (await fetchContactUsers([req.user.id])).get(String(req.user.id));
      if (!safePhone(sellerContact?.phone)) {
        return res.status(409).json({
          success: false,
          code: "SELLER_PHONE_REQUIRED",
          message: "Add a valid phone number to your profile before confirming orders (e.g. 03001234567 or +923001234567). The buyer sees it once you confirm.",
        });
      }
    }
    const { data: orderId, error } = await supabase.rpc("update_seller_order_status", {
      p_order_id: req.params.id,
      p_seller_id: req.user.id,
      p_status: status,
      p_rejection_reason: status === "rejected" ? rejectionReason : null,
    });
    if (error && ["PGRST202", "42883"].includes(error.code)) {
      const { data: order, error: orderError } = await supabase
        .from("orders")
        .select("id, seller_id, status")
        .eq("id", req.params.id)
        .maybeSingle();
      if (orderError) throw orderError;
      if (!order || order.seller_id !== req.user.id) {
        return res.status(404).json({ success: false, message: "Order not found for this seller" });
      }
      const currentStatus = String(order.status || "").toLowerCase();
      const allowedNext = {
        pending: ["processing"],
        confirmed: ["processing"],
        processing: ["shipped"],
        shipped: ["delivered"],
      };
      // Migration 018: an individual seller hands the item over in person, so an
      // accepted order may go straight to delivered (no shipped step).
      if (String(req.user?.seller_type || "").toLowerCase() !== "business") {
        allowedNext.processing = ["shipped", "delivered"];
      }

      if (!allowedNext[currentStatus]?.includes(status)) {
        return res.status(409).json({ success: false, message: `Cannot move order from ${order.status} to ${status}` });
      }
      const statusLabel = status[0].toUpperCase() + status.slice(1);
      const { error: updateError } = await supabase
        .from("orders")
        .update({ status: statusLabel, updated_at: new Date().toISOString() })
        .eq("id", order.id)
        .eq("seller_id", req.user.id);
      if (updateError) throw updateError;
      const { error: timelineError } = await supabase.from("order_timeline").insert({
        order_id: order.id,
        status: statusLabel,
        note: "Seller updated fulfillment status",
      });
      if (timelineError) throw timelineError;
      const updated = (await fetchSellerOrders(req.user.id)).find((item) => item.id === order.id);
      return res.json({ success: true, data: updated });
    }
    if (error) {
      const message = String(error.message || "");
      const statusCode = /not found/i.test(message) ? 404 : /transition|no longer|invalid/i.test(message) ? 409 : 500;
      return res.status(statusCode).json({
        success: false,
        message: statusCode === 500 ? "Unable to update seller order" : message,
      });
    }
    const data = (await fetchSellerOrders(req.user.id)).find((order) => order.id === orderId);
    if (!data) return res.status(404).json({ success: false, message: "Order not found for this seller" });
    return res.json({ success: true, data });
  } catch (error) {
    console.error("Seller order update failed:", error.message);
    return res.status(500).json({ success: false, message: "Unable to update seller order" });
  }
};

exports.getSellerEarnings = async (req, res) => {
  try {
    const orders = await fetchSellerOrders(req.user.id);
    const grossSales = orders.reduce((sum, order) => sum + Number(order.totalAmount || 0), 0);
    const deliveredOrders = orders.filter((order) => order.status === "Delivered");
    const deliveredSales = deliveredOrders.reduce((sum, order) => sum + Number(order.totalAmount || 0), 0);
    const paidDelivered = deliveredOrders.filter((order) => order.paymentStatus === "Paid");
    const availableBalance = paidDelivered.reduce((sum, order) => sum + Number(order.totalAmount || 0), 0);
    const pendingBalance = orders
      .filter((order) => order.status !== "Cancelled" && order.status !== "Returned")
      .reduce((sum, order) => {
        const isSettled = order.status === "Delivered" && order.paymentStatus === "Paid";
        return isSettled ? sum : sum + Number(order.totalAmount || 0);
      }, 0);
    const customerOrders = orders.map((order) => ({
      id: order.id,
      orderNumber: order.orderNumber,
      customerName: order.customerName,
      customerEmail: order.customerEmail,
      customerPhone: order.customerPhone,
      contactShared: order.contactShared,
      shippingAddress: order.shippingAddress,
      shippingCity: order.shippingCity,
      paymentMethod: order.paymentMethod,
      paymentStatus: order.paymentStatus,
      status: order.status,
      amount: order.totalAmount,
      orderDate: order.orderDate,
      items: order.items,
    }));
    return res.json({
      success: true,
      data: {
        grossSales,
        deliveredSales,
        availableBalance,
        pendingBalance,
        totalOrders: orders.length,
        deliveredOrders: deliveredOrders.length,
        customerOrders,
      },
    });
  } catch (error) {
    console.error("Seller earnings lookup failed:", error.message);
    return res.status(500).json({ success: false, message: "Unable to load seller earnings" });
  }
};
