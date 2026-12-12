const express = require("express");
const supabase = require("../config/supabase");
const { optionalProtect, requirePermission } = require("../middleware/auth");
const { logActivity } = require("../services/ActivityService");

const router = express.Router();
router.use(optionalProtect);
router.use((req, res, next) => {
  if (!req.user) return next();
  return requirePermission("marketplace", "view")(req, res, next);
});

function getCartOwner(req) {
  if (req.user?.id) return { table: "cart", key: "user_id", id: req.user.id, userId: req.user.id };
  const guestId = req.anonymousId || req.cookies?.guest_id || req.headers["x-guest-id"];
  return guestId
    ? { table: "guest_cart", key: "guest_id", id: guestId, guestId }
    : null;
}

function missingStockColumn(error) {
  return ["42703", "PGRST204"].includes(error?.code) && /stock/i.test(error.message || "");
}

function exceedsStock(stock, quantity) {
  return stock !== null && stock !== undefined &&
    Number.isFinite(Number(stock)) && quantity > Number(stock);
}

async function getProduct(productId) {
  let { data, error } = await supabase
    .from("products")
    .select("id, status, is_auction, stock")
    .eq("id", productId)
    .maybeSingle();
  if (missingStockColumn(error)) {
    ({ data, error } = await supabase
      .from("products")
      .select("id, status, is_auction")
      .eq("id", productId)
      .maybeSingle());
    if (data) data.stock = null;
  }
  if (error) throw error;
  return data;
}

async function getProducts(productIds) {
  if (!productIds.length) return new Map();
  const { data, error } = await supabase
    .from("products")
    .select("*")
    .in("id", productIds);
  if (error) throw error;
  return new Map((data || []).map((product) => [String(product.id), product]));
}

router.post("/", async (req, res) => {
  try {
    const owner = getCartOwner(req);
    const productId = req.body?.product_id || req.body?.productId;
    const quantity = Number(req.body?.quantity ?? req.body?.qty ?? 1);
    if (!owner) return res.status(401).json({ success: false, message: "Sign in or start a guest session" });
    if (!productId || !Number.isInteger(quantity) || quantity < 1 || quantity > 99) {
      return res.status(400).json({ success: false, message: "A product and quantity from 1 to 99 are required" });
    }

    const product = await getProduct(productId);
    if (!product || product.status !== "active") {
      return res.status(404).json({ success: false, message: "Product is unavailable" });
    }
    if (product.is_auction) {
      return res.status(400).json({ success: false, message: "Auction listings cannot be added to the cart" });
    }

    const { data: existing, error: lookupError } = await supabase
      .from(owner.table)
      .select("id, qty")
      .eq(owner.key, owner.id)
      .eq("product_id", productId)
      .maybeSingle();
    if (lookupError) throw lookupError;
    const nextQuantity = Number(existing?.qty || 0) + quantity;
    if (exceedsStock(product.stock, nextQuantity)) {
      return res.status(409).json({ success: false, message: "Requested quantity exceeds available stock" });
    }

    const result = existing
      ? await supabase.from(owner.table).update({ qty: Number(existing.qty) + quantity }).eq("id", existing.id)
      : await supabase.from(owner.table).insert({ [owner.key]: owner.id, product_id: productId, qty: quantity });
    if (result.error) throw result.error;

    let activityWarning;
    try {
      await logActivity({
        userId: owner.userId,
        guestId: owner.guestId,
        type: "add_to_cart",
        productId,
        metadata: { quantity },
      });
    } catch (activityError) {
      activityWarning = "Cart updated, but the activity could not be recorded.";
      console.error("Cart activity recording failed:", activityError.message);
    }
    return res.json({ success: true, ...(activityWarning ? { warning: activityWarning } : {}) });
  } catch (error) {
    console.error("Cart add failed:", error.message);
    return res.status(500).json({ success: false, message: "Unable to add item to cart" });
  }
});

router.get("/", async (req, res) => {
  try {
    const owner = getCartOwner(req);
    if (!owner) return res.json({ success: true, data: [], items: [] });

    const { data, error } = await supabase
      .from(owner.table)
      .select("id, qty, product_id")
      .eq(owner.key, owner.id)
      .order("id", { ascending: true });
    if (error) throw error;

    const products = await getProducts(
      [...new Set((data || []).map((row) => String(row.product_id)))]
    );
    const items = (data || []).map((row) => {
      const product = products.get(String(row.product_id)) || {};
      return {
        id: String(row.product_id),
        cart_id: String(row.id),
        product_id: String(row.product_id),
        title: product.title || "",
        price: Number(product.price || 0),
        images: Array.isArray(product.images) ? product.images : [],
        image: product.images?.[0] || "",
        quantity: Number(row.qty),
        qty: Number(row.qty),
        product,
      };
    });
    return res.json({ success: true, data: items, items });
  } catch (error) {
    console.error("Cart fetch failed:", error.message);
    return res.status(500).json({ success: false, message: "Unable to load cart" });
  }
});

async function findOwnedCartItem(owner, id) {
  let byId = await supabase.from(owner.table)
    .select("id, product_id")
    .eq(owner.key, owner.id)
    .eq("id", id)
    .maybeSingle();
  if (byId.error) throw byId.error;
  let item = byId.data;
  if (!item) {
    const byProduct = await supabase.from(owner.table)
      .select("id, product_id")
      .eq(owner.key, owner.id)
      .eq("product_id", id)
      .maybeSingle();
    if (byProduct.error) throw byProduct.error;
    item = byProduct.data;
  }
  if (!item) return null;
  return { ...item, products: await getProduct(item.product_id) };
}

async function updateCartItem(req, res) {
  try {
    const owner = getCartOwner(req);
    const quantity = Number(req.body?.quantity ?? req.body?.qty);
    if (!owner) return res.status(401).json({ success: false, message: "Sign in or start a guest session" });
    if (!Number.isInteger(quantity) || quantity < 1 || quantity > 99) {
      return res.status(400).json({ success: false, message: "Quantity must be from 1 to 99" });
    }
    const item = await findOwnedCartItem(owner, req.params.id);
    if (!item) return res.status(404).json({ success: false, message: "Cart item not found" });
    const product = item.products;
    if (!product || product.status !== "active" || product.is_auction) {
      return res.status(409).json({ success: false, message: "This product is no longer available in the cart" });
    }
    if (exceedsStock(product.stock, quantity)) {
      return res.status(409).json({ success: false, message: "Requested quantity exceeds available stock" });
    }
    const { error } = await supabase.from(owner.table).update({ qty: quantity }).eq("id", item.id).eq(owner.key, owner.id);
    if (error) throw error;
    return res.json({ success: true });
  } catch (error) {
    console.error("Cart update failed:", error.message);
    return res.status(500).json({ success: false, message: "Unable to update cart" });
  }
}

router.patch("/:id", updateCartItem);
router.put("/:id", updateCartItem);

router.delete("/:id", async (req, res) => {
  try {
    const owner = getCartOwner(req);
    if (!owner) return res.status(401).json({ success: false, message: "Sign in or start a guest session" });
    // Delete in one query (by cart row id, else by product id); no product lookup is needed to remove a row.
    const removeBy = async (column) => {
      const { data, error } = await supabase.from(owner.table)
        .delete()
        .eq(owner.key, owner.id)
        .eq(column, req.params.id)
        .select("product_id");
      if (error && error.code !== "22P02") throw error; // 22P02: id is not valid for this column
      return error ? [] : data || [];
    };
    let removed = await removeBy("id");
    if (!removed.length) removed = await removeBy("product_id");
    if (!removed.length) return res.status(404).json({ success: false, message: "Cart item not found" });

    // Record the activity without making the buyer wait for it.
    logActivity({
      userId: owner.userId,
      guestId: owner.guestId,
      type: "remove_from_cart",
      productId: removed[0].product_id,
    }).catch((activityError) => {
      console.error("Cart removal activity recording failed:", activityError.message);
    });
    return res.json({ success: true });
  } catch (error) {
    console.error("Cart removal failed:", error.message);
    return res.status(500).json({ success: false, message: "Unable to remove cart item" });
  }
});

module.exports = router;
