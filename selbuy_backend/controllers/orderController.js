const supabase = require("../config/supabase");

// =====================================================
// PLACE ORDER (from cart)  body: { shipping_address, phone }
// =====================================================
const placeOrder = async (req, res) => {
  try {
    const user_id = req.user?.id;
    const { shipping_address, phone } = req.body;

    if (!user_id) {
      return res.status(401).json({ success: false, message: "Login required" });
    }
    if (!shipping_address || !phone) {
      return res.status(400).json({
        success: false,
        message: "shipping_address and phone are required",
      });
    }

    // 1. get cart with product prices
    const { data: cartRows, error: cartErr } = await supabase
      .from("cart_items")
      .select(
        `
        id,
        quantity,
        product_id,
        product:products (id, title, price, status, is_auction)
      `
      )
      .eq("user_id", user_id);

    if (cartErr) {
      return res.status(500).json({ success: false, message: cartErr.message });
    }

    const valid = (cartRows || []).filter(
      (r) => r.product && r.product.status === "active" && !r.product.is_auction
    );

    if (valid.length === 0) {
      return res.status(400).json({ success: false, message: "Cart is empty" });
    }

    const total_amount = valid.reduce(
      (sum, r) => sum + Number(r.product.price) * Number(r.quantity),
      0
    );

    // 2. create order
    const { data: order, error: orderErr } = await supabase
      .from("orders")
      .insert([
        {
          user_id,
          total_amount,
          status: "pending",
          shipping_address,
          phone,
        },
      ])
      .select()
      .single();

    if (orderErr) {
      return res.status(500).json({ success: false, message: orderErr.message });
    }

    // 3. order items
    const orderItems = valid.map((r) => ({
      order_id: order.id,
      product_id: r.product_id,
      title: r.product.title,
      price: r.product.price,
      quantity: r.quantity,
    }));

    const { error: itemsErr } = await supabase.from("order_items").insert(orderItems);

    if (itemsErr) {
      // rollback order
      await supabase.from("orders").delete().eq("id", order.id);
      return res.status(500).json({ success: false, message: itemsErr.message });
    }

    // 4. clear cart
    await supabase.from("cart_items").delete().eq("user_id", user_id);

    return res.status(201).json({
      success: true,
      message: "Order placed successfully",
      data: order,
    });
  } catch (error) {
    console.error("Place Order Error:", error);
    return res.status(500).json({ success: false, message: "Internal server error" });
  }
};

// =====================================================
// BUY NOW (single product, skip cart)
// body: { product_id, quantity?, shipping_address, phone }
// =====================================================
const buyNow = async (req, res) => {
  try {
    const user_id = req.user?.id;
    const { product_id, quantity = 1, shipping_address, phone } = req.body;

    if (!user_id) {
      return res.status(401).json({ success: false, message: "Login required" });
    }
    if (!product_id || !shipping_address || !phone) {
      return res.status(400).json({
        success: false,
        message: "product_id, shipping_address and phone are required",
      });
    }

    const qty = Math.max(1, Number(quantity) || 1);

    const { data: product, error: pErr } = await supabase
      .from("products")
      .select("id, title, price, status, is_auction")
      .eq("id", product_id)
      .single();

    if (pErr || !product) {
      return res.status(404).json({ success: false, message: "Product not found" });
    }
    if (product.status !== "active") {
      return res.status(400).json({ success: false, message: "Product not available" });
    }
    if (product.is_auction) {
      return res.status(400).json({ success: false, message: "Use bid for auction products" });
    }

    const total_amount = Number(product.price) * qty;

    const { data: order, error: orderErr } = await supabase
      .from("orders")
      .insert([
        {
          user_id,
          total_amount,
          status: "pending",
          shipping_address,
          phone,
        },
      ])
      .select()
      .single();

    if (orderErr) {
      return res.status(500).json({ success: false, message: orderErr.message });
    }

    const { error: itemsErr } = await supabase.from("order_items").insert([
      {
        order_id: order.id,
        product_id: product.id,
        title: product.title,
        price: product.price,
        quantity: qty,
      },
    ]);

    if (itemsErr) {
      await supabase.from("orders").delete().eq("id", order.id);
      return res.status(500).json({ success: false, message: itemsErr.message });
    }

    return res.status(201).json({
      success: true,
      message: "Order placed successfully",
      data: order,
    });
  } catch (error) {
    console.error("Buy Now Error:", error);
    return res.status(500).json({ success: false, message: "Internal server error" });
  }
};

// =====================================================
// GET MY ORDERS
// =====================================================
const getMyOrders = async (req, res) => {
  try {
    const user_id = req.user?.id;
    if (!user_id) {
      return res.status(401).json({ success: false, message: "Login required" });
    }

    const { data, error } = await supabase
      .from("orders")
      .select(
        `
        id, total_amount, status, shipping_address, phone, created_at,
        items:order_items (id, product_id, title, price, quantity)
      `
      )
      .eq("user_id", user_id)
      .order("created_at", { ascending: false });

    if (error) {
      return res.status(500).json({ success: false, message: error.message });
    }

    return res.status(200).json({
      success: true,
      count: data?.length || 0,
      data: data || [],
    });
  } catch (error) {
    console.error("Get My Orders Error:", error);
    return res.status(500).json({ success: false, message: "Internal server error" });
  }
};

// =====================================================
// GET SINGLE ORDER
// =====================================================
const getOrderById = async (req, res) => {
  try {
    const user_id = req.user?.id;
    const { id } = req.params;

    if (!user_id) {
      return res.status(401).json({ success: false, message: "Login required" });
    }

    const { data, error } = await supabase
      .from("orders")
      .select(
        `
        id, total_amount, status, shipping_address, phone, created_at,
        items:order_items (id, product_id, title, price, quantity)
      `
      )
      .eq("id", id)
      .eq("user_id", user_id)
      .single();

    if (error || !data) {
      return res.status(404).json({ success: false, message: "Order not found" });
    }

    return res.status(200).json({ success: true, data });
  } catch (error) {
    console.error("Get Order Error:", error);
    return res.status(500).json({ success: false, message: "Internal server error" });
  }
};

module.exports = {
  placeOrder,
  buyNow,
  getMyOrders,
  getOrderById,
};