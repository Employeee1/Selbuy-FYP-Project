// D:\Selbuy\backend\routes\GuestRoutes.js
const express = require("express");
const { v4: uuidv4 } = require("uuid");
const supabase = require("../config/supabase");
const { mergeGuestData } = require("../services/GuestService");
const recommendationService = require("../services/recommendationService");
const { logActivity } = require("../services/ActivityService");
const { protect } = require("../middleware/auth");

const router = express.Router();

function missingStockColumn(error) {
  return ["42703", "PGRST204"].includes(error?.code) && /stock/i.test(error.message || "");
}

function exceedsStock(stock, quantity) {
  return stock !== null && stock !== undefined &&
    Number.isFinite(Number(stock)) && quantity > Number(stock);
}

async function getGuestProduct(productId) {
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

/* ============================================================
   GUEST SESSION
   ============================================================ */
router.post("/guest/session", async (req, res) => {
  try {
    let guestId = req.cookies?.guest_id;

    if (!guestId) {
      guestId = uuidv4();
      res.cookie("guest_id", guestId, {
        httpOnly: true,
        secure: process.env.NODE_ENV === "production" || process.env.COOKIE_SECURE === "true",
        sameSite: "lax",
        maxAge: 1000 * 60 * 60 * 24 * 180,
        path: "/",
      });
      const { error } = await supabase
        .from("guests")
        .upsert({ id: guestId, last_seen: new Date().toISOString() });
      if (error) throw error;
    } else {
      const { error } = await supabase
        .from("guests")
        .update({ last_seen: new Date().toISOString() })
        .eq("id", guestId);
      if (error) throw error;
    }

    res.json({ success: true, guestId });
  } catch (err) {
    console.error("guest/session:", err);
    res.status(500).json({ success: false, message: err.message });
  }
});

/* ============================================================
   GUEST CART
   ============================================================ */
router.post("/guest/cart", async (req, res) => {
  try {
    const guestId = req.anonymousId || req.cookies?.guest_id || req.headers["x-guest-id"];
    const { productId, qty = 1 } = req.body;
    const quantity = Number(qty);

    if (
      !guestId ||
      !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(String(productId || "")) ||
      !Number.isInteger(quantity) ||
      quantity < 1 ||
      quantity > 99
    ) {
      return res.status(400).json({ success: false, message: "A valid product and quantity from 1 to 99 are required" });
    }

    const product = await getGuestProduct(productId);
    if (!product || product.status !== "active") {
      return res.status(404).json({ success: false, message: "Product is unavailable" });
    }
    if (product.is_auction) {
      return res.status(400).json({ success: false, message: "Auction listings cannot be added to the cart" });
    }

    const { data: existing, error: lookupError } = await supabase
      .from("guest_cart")
      .select("*")
      .eq("guest_id", guestId)
      .eq("product_id", productId)
      .maybeSingle();
    if (lookupError) throw lookupError;

    const nextQuantity = Number(existing?.qty || 0) + quantity;
    if (exceedsStock(product.stock, nextQuantity)) {
      return res.status(409).json({ success: false, message: "Requested quantity exceeds available stock" });
    }
    const writeResult = existing
      ? await supabase
        .from("guest_cart")
        .update({ qty: nextQuantity })
        .eq("id", existing.id)
      : await supabase
        .from("guest_cart")
        .insert({ guest_id: guestId, product_id: productId, qty: quantity });
    if (writeResult.error) throw writeResult.error;

    let warning;
    try {
      await logActivity({ guestId, type: "add_to_cart", productId, metadata: { quantity } });
    } catch (activityError) {
      warning = "Cart updated, but the activity could not be recorded.";
      console.error("Guest cart activity recording failed:", activityError.message);
    }
    res.json({ success: true, ...(warning ? { warning } : {}) });
  } catch (err) {
    console.error("guest/cart POST:", err);
    res.status(500).json({ success: false, message: err.message });
  }
});

router.patch("/guest/cart/:productId", async (req, res) => {
  try {
    const guestId = req.anonymousId || req.cookies?.guest_id || req.headers["x-guest-id"];
    const quantity = Number(req.body?.qty ?? req.body?.quantity);
    if (
      !guestId ||
      !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(String(req.params.productId || "")) ||
      !Number.isInteger(quantity) ||
      quantity < 1 ||
      quantity > 99
    ) {
      return res.status(400).json({ success: false, message: "A product and quantity from 1 to 99 are required" });
    }

    const product = await getGuestProduct(req.params.productId);
    if (!product || product.status !== "active") {
      return res.status(409).json({ success: false, message: "This product is no longer available in the cart" });
    }
    if (product.is_auction) {
      return res.status(409).json({ success: false, message: "Auction listings cannot be kept in the cart" });
    }

    const { data: item, error: lookupError } = await supabase
      .from("guest_cart")
      .select("id, qty")
      .eq("guest_id", guestId)
      .eq("product_id", req.params.productId)
      .maybeSingle();
    if (lookupError) throw lookupError;
    if (!item) return res.status(404).json({ success: false, message: "Cart item not found" });
    if (exceedsStock(product.stock, quantity)) {
      return res.status(409).json({ success: false, message: "Requested quantity exceeds available stock" });
    }

    const { error: updateError } = await supabase
      .from("guest_cart")
      .update({ qty: quantity })
      .eq("id", item.id)
      .eq("guest_id", guestId);
    if (updateError) throw updateError;

    try {
      await logActivity({
        guestId,
        type: quantity > Number(item.qty) ? "add_to_cart" : "remove_from_cart",
        productId: req.params.productId,
        metadata: { quantity },
      });
    } catch (activityError) {
      console.error("Guest cart quantity activity recording failed:", activityError.message);
    }
    return res.json({ success: true });
  } catch (error) {
    console.error("Guest cart quantity update failed:", error.message);
    return res.status(500).json({ success: false, message: "Unable to update guest cart" });
  }
});

router.get("/guest/cart", async (req, res) => {
  try {
    const guestId = req.anonymousId || req.cookies?.guest_id || req.headers["x-guest-id"];
    if (!guestId) return res.json({ success: true, items: [] });

    const { data, error } = await supabase
      .from("guest_cart")
      .select("id, qty, product_id")
      .eq("guest_id", guestId);

    if (error) throw error;

    const productIds = [...new Set((data || []).map((row) => row.product_id))];
    let productsById = new Map();
    if (productIds.length) {
      const { data: products, error: productError } = await supabase
        .from("products")
        .select("id, title, price, images")
        .in("id", productIds);
      if (productError) throw productError;
      productsById = new Map((products || []).map((product) => [String(product.id), product]));
    }
    const items = (data || []).map((row) => {
      const p = productsById.get(String(row.product_id)) || {};
      return {
        id: String(row.product_id),
        title: p.title || "",
        price: Number(p.price || 0),
        image: p.images?.[0] || "",
        qty: row.qty,
      };
    });

    res.json({ success: true, items });
  } catch (err) {
    console.error("guest/cart GET:", err);
    res.status(500).json({ success: false, message: "Unable to load guest cart" });
  }
});

router.delete("/guest/cart/:productId", async (req, res) => {
  try {
    const guestId = req.anonymousId || req.cookies?.guest_id || req.headers["x-guest-id"];
    if (!guestId) return res.status(400).json({ success: false });

    const { data, error } = await supabase
      .from("guest_cart")
      .delete()
      .eq("guest_id", guestId)
      .eq("product_id", req.params.productId)
      .select("product_id");
    if (error) throw error;

    let warning;
    if (data?.length) {
      try {
        await logActivity({ guestId, type: "remove_from_cart", productId: req.params.productId });
      } catch (activityError) {
        warning = "Cart updated, but the activity could not be recorded.";
        console.error("Guest cart removal activity recording failed:", activityError.message);
      }
    }
    res.json({ success: true, ...(warning ? { warning } : {}) });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

/* ============================================================
   GUEST PRODUCT VIEWS
   ============================================================ */
router.post("/guest/track-view", async (req, res) => {
  try {
    const guestId = req.anonymousId || req.cookies?.guest_id || req.headers["x-guest-id"];
    const { productId } = req.body;
    if (
      !guestId ||
      !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(String(productId || ""))
    ) {
      return res.status(400).json({ success: false, message: "A valid product ID is required" });
    }
    const { error } = await supabase
      .from("guest_views")
      .insert({ guest_id: guestId, product_id: productId });
    if (error) throw error;
    let warning;
    try {
      await logActivity({ guestId, type: "view", productId });
    } catch (activityError) {
      warning = "View recorded, but recommendation activity could not be saved.";
      console.error("Guest view activity recording failed:", activityError.message);
    }
    res.json({ success: true, ...(warning ? { warning } : {}) });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

/* ============================================================
   MERGE ENDPOINT (uses service — no circular import)
   ============================================================ */
router.post("/auth/merge-guest", protect, async (req, res) => {
  try {
    const guestId = req.cookies?.guest_id || req.headers["x-guest-id"] || req.headers["x-anonymous-id"];
    const userId = req.user.id;

    if (!guestId || !userId) {
      return res
        .status(400)
        .json({ success: false, message: "guestId and userId required" });
    }
    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(String(guestId))) {
      return res.status(400).json({ success: false, message: "A valid guest session ID is required" });
    }

    const result = await mergeGuestData(guestId, userId);
    await recommendationService.mergeAnonymous({ userId, anonymousId: guestId });
    res.clearCookie("guest_id", {
      path: "/",
      sameSite: "lax",
      secure: process.env.NODE_ENV === "production" || process.env.COOKIE_SECURE === "true",
    });
    res.json({ success: true, ...result, activityHistoryMerged: true });
  } catch (err) {
    console.error("merge-guest:", err);
    res.status(500).json({ success: false, message: err.message });
  }
});

module.exports = router;
