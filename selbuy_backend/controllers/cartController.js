const supabase = require("../config/supabase");

// =====================================================
// GET MY CART
// =====================================================
const getCart = async (req, res) => {
  try {
    const user_id = req.user?.id; // auth middleware se

    if (!user_id) {
      return res.status(401).json({ success: false, message: "Login required" });
    }

    const { data, error } = await supabase
      .from("cart_items")
      .select(
        `
        id,
        quantity,
        product_id,
        created_at,
        product:products (
          id, title, description, price, old_price, category,
          condition, location, images, status, is_auction,
          seller:users(id, name, email)
        )
      `
      )
      .eq("user_id", user_id)
      .order("created_at", { ascending: false });

    if (error) {
      return res.status(500).json({ success: false, message: error.message });
    }

    // only active products
    const items = (data || [])
      .filter((row) => row.product && row.product.status === "active")
      .map((row) => ({
        cart_id: row.id,
        quantity: row.quantity,
        product_id: row.product_id,
        ...row.product,
        seller: row.product?.seller,
      }));

    return res.status(200).json({
      success: true,
      count: items.length,
      data: items,
    });
  } catch (error) {
    console.error("Get Cart Error:", error);
    return res.status(500).json({ success: false, message: "Internal server error" });
  }
};

// =====================================================
// ADD TO CART  (body: { product_id, quantity? })
// =====================================================
const addToCart = async (req, res) => {
  try {
    const user_id = req.user?.id;
    const { product_id, quantity = 1 } = req.body;

    if (!user_id) {
      return res.status(401).json({ success: false, message: "Login required" });
    }
    if (!product_id) {
      return res.status(400).json({ success: false, message: "product_id is required" });
    }

    const qty = Math.max(1, Number(quantity) || 1);

    // product exists + active?
    const { data: product, error: pErr } = await supabase
      .from("products")
      .select("id, status, is_auction")
      .eq("id", product_id)
      .single();

    if (pErr || !product) {
      return res.status(404).json({ success: false, message: "Product not found" });
    }
    if (product.status !== "active") {
      return res.status(400).json({ success: false, message: "Product is not available" });
    }
    if (product.is_auction) {
      return res.status(400).json({ success: false, message: "Auction items cannot be added to cart. Place a bid instead." });
    }

    // already in cart? → increase qty
    const { data: existing } = await supabase
      .from("cart_items")
      .select("id, quantity")
      .eq("user_id", user_id)
      .eq("product_id", product_id)
      .maybeSingle();

    let result;
    if (existing) {
      const { data, error } = await supabase
        .from("cart_items")
        .update({
          quantity: existing.quantity + qty,
          updated_at: new Date().toISOString(),
        })
        .eq("id", existing.id)
        .select()
        .single();
      if (error) {
        return res.status(500).json({ success: false, message: error.message });
      }
      result = data;
    } else {
      const { data, error } = await supabase
        .from("cart_items")
        .insert([{ user_id, product_id, quantity: qty }])
        .select()
        .single();
      if (error) {
        return res.status(500).json({ success: false, message: error.message });
      }
      result = data;
    }

    return res.status(200).json({
      success: true,
      message: "Added to cart",
      data: result,
    });
  } catch (error) {
    console.error("Add To Cart Error:", error);
    return res.status(500).json({ success: false, message: "Internal server error" });
  }
};

// =====================================================
// UPDATE QTY  (params: id = cart_item id, body: { quantity })
// =====================================================
const updateCartItem = async (req, res) => {
  try {
    const user_id = req.user?.id;
    const { id } = req.params;
    const { quantity } = req.body;

    if (!user_id) {
      return res.status(401).json({ success: false, message: "Login required" });
    }

    const qty = Number(quantity);

    // qty < 1 → delete
    if (qty < 1) {
      const { error } = await supabase
        .from("cart_items")
        .delete()
        .eq("id", id)
        .eq("user_id", user_id);

      if (error) {
        return res.status(500).json({ success: false, message: error.message });
      }
      return res.status(200).json({ success: true, message: "Item removed from cart" });
    }

    const { data, error } = await supabase
      .from("cart_items")
      .update({ quantity: qty, updated_at: new Date().toISOString() })
      .eq("id", id)
      .eq("user_id", user_id)
      .select()
      .single();

    if (error) {
      return res.status(500).json({ success: false, message: error.message });
    }
    if (!data) {
      return res.status(404).json({ success: false, message: "Cart item not found" });
    }

    return res.status(200).json({
      success: true,
      message: "Cart updated",
      data,
    });
  } catch (error) {
    console.error("Update Cart Error:", error);
    return res.status(500).json({ success: false, message: "Internal server error" });
  }
};

// =====================================================
// REMOVE FROM CART
// =====================================================
const removeFromCart = async (req, res) => {
  try {
    const user_id = req.user?.id;
    const { id } = req.params;

    if (!user_id) {
      return res.status(401).json({ success: false, message: "Login required" });
    }

    const { error } = await supabase
      .from("cart_items")
      .delete()
      .eq("id", id)
      .eq("user_id", user_id);

    if (error) {
      return res.status(500).json({ success: false, message: error.message });
    }

    return res.status(200).json({
      success: true,
      message: "Removed from cart",
    });
  } catch (error) {
    console.error("Remove Cart Error:", error);
    return res.status(500).json({ success: false, message: "Internal server error" });
  }
};

// =====================================================
// CLEAR CART
// =====================================================
const clearCart = async (req, res) => {
  try {
    const user_id = req.user?.id;
    if (!user_id) {
      return res.status(401).json({ success: false, message: "Login required" });
    }

    const { error } = await supabase
      .from("cart_items")
      .delete()
      .eq("user_id", user_id);

    if (error) {
      return res.status(500).json({ success: false, message: error.message });
    }

    return res.status(200).json({ success: true, message: "Cart cleared" });
  } catch (error) {
    console.error("Clear Cart Error:", error);
    return res.status(500).json({ success: false, message: "Internal server error" });
  }
};

module.exports = {
  getCart,
  addToCart,
  updateCartItem,
  removeFromCart,
  clearCart,
};