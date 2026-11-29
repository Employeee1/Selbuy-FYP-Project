// D:\Selbuy\backend\routes\WishlistRoutes.js
const express = require("express");
const supabase = require("../config/supabase");
const { optionalProtect, requirePermission } = require("../middleware/auth");
const { logActivity } = require("../services/ActivityService");

const router = express.Router();
router.use(optionalProtect);
router.use((req, res, next) => {
  if (!req.user) return next();
  return requirePermission("wishlist", "view")(req, res, next);
});

function getWishlistOwner(req) {
  if (req.user?.id) return { table: "wishlist", key: "user_id", id: req.user.id, userId: req.user.id };
  const guestId =
    req.anonymousId ||
    req.cookies?.guest_id ||
    req.headers["x-guest-id"] ||
    req.headers["x-anonymous-id"];
  return guestId
    ? { table: "guest_wishlist", key: "guest_id", id: guestId, guestId }
    : null;
}

/* ============================================
   POST /api/wishlist — add (works for both user & guest)
   ============================================ */
router.post("/wishlist", async (req, res) => {
  try {
    const owner = getWishlistOwner(req);
    const { productId } = req.body;

    if (!owner) return res.status(401).json({ success: false, message: "Sign in or start a guest session" });
    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(String(productId || ""))) {
      return res
        .status(400)
        .json({ success: false, message: "A valid product is required" });
    }
    const { data: wishProduct } = await supabase
      .from("products")
      .select("id, status")
      .eq("id", productId)
      .maybeSingle();
    if (!wishProduct) {
      return res.status(404).json({ success: false, message: "This product no longer exists" });
    }

    // Upsert (idempotent)
    const { error } = await supabase
      .from(owner.table)
      .upsert(
        { [owner.key]: owner.id, product_id: productId },
        { onConflict: `${owner.key},product_id`, ignoreDuplicates: true }
      );

    if (error) throw error;

    let activityWarning;
    try {
      await logActivity({
        userId: owner.userId,
        guestId: owner.guestId,
        type: "wishlist_add",
        productId,
      });
    } catch (activityError) {
      activityWarning = "Wishlist updated, but the activity could not be recorded.";
      console.error("Wishlist activity recording failed:", activityError.message);
    }
    return res.json({ success: true, ...(activityWarning ? { warning: activityWarning } : {}) });
  } catch (err) {
    console.error("wishlist POST:", err);
    return res.status(500).json({ success: false, message: "Unable to update your wishlist right now" });
  }
});

/* ============================================
   GET /api/wishlist — my wishlist
   ============================================ */
router.get("/wishlist", async (req, res) => {
  try {
    const owner = getWishlistOwner(req);
    if (!owner) return res.json({ success: true, data: [], items: [] });

    const { data, error } = await supabase
      .from(owner.table)
      .select("id, product_id, created_at")
      .eq(owner.key, owner.id)
      .order("created_at", { ascending: false });

    if (error) throw error;

    const productIds = [...new Set((data || []).map((row) => row.product_id))];
    let productsById = new Map();
    if (productIds.length) {
      const { data: products, error: productError } = await supabase
        .from("products")
        .select("*")
        .in("id", productIds);
      if (productError) throw productError;
      productsById = new Map((products || []).map((product) => [String(product.id), product]));
    }

    // Normalize shape for frontend
    const items = (data || []).map((row) => {
      const product = productsById.get(String(row.product_id)) || null;
      return {
        id: String(row.product_id),
        product,
        title: product?.title || "",
        price: Number(product?.price || 0),
        images: product?.images || [],
      };
    });

    return res.json({ success: true, data: items, items });
  } catch (err) {
    console.error("wishlist GET:", err);
    console.error("Wishlist fetch failed:", err.message);
    return res.status(500).json({ success: false, message: "Unable to load wishlist" });
  }
});

/* ============================================
   DELETE /api/wishlist/:productId
   ============================================ */
router.delete("/wishlist/:productId", async (req, res) => {
  try {
    const owner = getWishlistOwner(req);
    if (!owner) return res.status(401).json({ success: false, message: "Sign in or start a guest session" });

    const { data, error } = await supabase
      .from(owner.table)
      .delete()
      .eq(owner.key, owner.id)
      .eq("product_id", req.params.productId)
      .select("product_id");
    if (error) throw error;

    let activityWarning;
    if (data?.length) {
      try {
        await logActivity({
          userId: owner.userId,
          guestId: owner.guestId,
          type: "wishlist_remove",
          productId: req.params.productId,
        });
      } catch (activityError) {
        activityWarning = "Wishlist updated, but the activity could not be recorded.";
        console.error("Wishlist removal activity recording failed:", activityError.message);
      }
    }
    return res.json({ success: true, ...(activityWarning ? { warning: activityWarning } : {}) });
  } catch (err) {
    console.error("Wishlist removal failed:", err.message);
    return res.status(500).json({ success: false, message: "Unable to remove wishlist item" });
  }
});

module.exports = router;
