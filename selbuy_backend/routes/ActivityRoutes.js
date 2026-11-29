// D:\Selbuy\backend\routes\ActivityRoutes.js
const express = require("express");
const supabase = require("../config/supabase");
const { optionalProtect } = require("../middleware/auth");
const { logActivity } = require("../services/ActivityService");

const router = express.Router();
const ACTIVITY_TYPES = new Set([
  "view",
  "dwell",
  "click",
  "search",
  "add_to_cart",
  "remove_from_cart",
  "wishlist_add",
  "wishlist_remove",
  "purchase",
  "compare",
  "compare_remove",
  "bid",
  "review",
]);
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
router.use(optionalProtect);

/* ============================================
   POST /api/activities
   Body: { type: 'search'|'click'|'view', query?, productId?, category? }
   ============================================ */
router.post("/activities", async (req, res) => {
  try {
    const userId = req.user?.id || null;
    const guestId = req.anonymousId || req.cookies?.guest_id || req.headers["x-guest-id"];
    const { type, query, productId, category, metadata, eventId } = req.body;

    if (!ACTIVITY_TYPES.has(String(type || "").toLowerCase())) {
      return res.status(400).json({ success: false, message: "Unsupported activity type" });
    }
    if (eventId && !UUID_PATTERN.test(String(eventId))) {
      return res.status(400).json({ success: false, message: "eventId must be a valid UUID" });
    }
    if (query != null && (typeof query !== "string" || query.length > 300)) {
      return res.status(400).json({ success: false, message: "query must be at most 300 characters" });
    }
    if (productId && !UUID_PATTERN.test(String(productId))) {
      return res.status(400).json({ success: false, message: "productId must be a valid UUID" });
    }
    if (metadata != null && (typeof metadata !== "object" || Array.isArray(metadata))) {
      return res.status(400).json({ success: false, message: "metadata must be an object" });
    }
    if (String(type).toLowerCase() === "dwell") {
      const seconds = Number(metadata?.duration_seconds);
      if (!productId || !Number.isFinite(seconds) || seconds < 1 || seconds > 3600) {
        return res.status(400).json({ success: false, message: "dwell requires a product and duration_seconds from 1 to 3600" });
      }
    }

    await logActivity({
      userId,
      guestId,
      type,
      query,
      productId,
      category,
      metadata,
      eventId,
    });

    return res.json({ success: true });
  } catch (err) {
    console.error("activities POST:", err);
    return res
      .status(500)
      .json({ success: false, message: err.message });
  }
});

/* ============================================
   GET /api/activities/my — recent activities
   ============================================ */
router.get("/activities/my", async (req, res) => {
  try {
    const userId = req.user?.id || null;
    const guestId = req.anonymousId || req.cookies?.guest_id || req.headers["x-guest-id"] || null;

    let q = supabase.from("user_activities").select("*").order("created_at", {
      ascending: false,
    });
    if (userId) q = q.eq("user_id", userId);
    else if (guestId) q = q.eq("guest_id", guestId);
    else return res.json({ success: true, data: [] });

    const { data, error } = await q.limit(50);
    if (error) throw error;
    const productIds = [...new Set((data || []).map((row) => row.product_id).filter(Boolean))];
    let productsById = new Map();
    if (productIds.length) {
      const { data: products, error: productError } = await supabase
        .from("products")
        .select("id,title,category")
        .in("id", productIds);
      if (!productError) productsById = new Map((products || []).map((product) => [product.id, product]));
    }
    const enriched = (data || []).map((row) => {
      const product = productsById.get(row.product_id);
      return { ...row, product_title: product?.title || null, category: row.category || product?.category || null };
    });
    return res.json({ success: true, data: enriched });
  } catch (err) {
    return res
      .status(500)
      .json({ success: false, message: err.message });
  }
});

module.exports = router;
