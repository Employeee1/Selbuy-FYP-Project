const service = require("../services/recommendationService");
const ALLOWED_EVENTS = new Set([
  "view",
  "click",
  "search",
  "add_to_cart",
  "remove_from_cart",
  "purchase",
  "wishlist",
  "wishlist_remove",
  "compare",
  "compare_remove",
  "bid",
  "review",
]);
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function resolveBuyerId(req) {
  return (req.user && (req.user.id || req.user.user_id)) || null;
}

function resolveAnonymousId(req) {
  return (
    req.anonymousId ||
    req.cookies?.guest_id ||
    req.cookies?.anonymous_id ||
    req.headers["x-anonymous-id"] ||
    null
  );
}

async function getRecommendations(req, res) {
  try {
    const userId = resolveBuyerId(req);
    const anonymousId = resolveAnonymousId(req);
    if (!userId && !anonymousId) {
      return res.status(401).json({
        success: false,
        message: "Authentication or x-anonymous-id required",
      });
    }
    if (anonymousId && !UUID_PATTERN.test(String(anonymousId))) {
      return res.status(400).json({
        success: false,
        message: "x-anonymous-id must be a valid UUID",
      });
    }

    const requestedTopK = req.query.n ?? req.query.top_k;
    const topK = requestedTopK === undefined ? 8 : Number(requestedTopK);
    if (!Number.isInteger(topK) || topK < 1 || topK > 50) {
      return res.status(400).json({
        success: false,
        message: "n must be an integer between 1 and 50",
      });
    }
    const strategy = String(req.query.strategy || "hybrid").toLowerCase();
    if (!["hybrid", "content", "collaborative", "cf", "als", "popular"].includes(strategy)) {
      return res.status(400).json({
        success: false,
        message: "strategy must be hybrid, content, collaborative, or popular",
      });
    }
    const location = String(req.query.location || "").trim().slice(0, 100);

    const result = await service.getRecommendations({
      userId,
      anonymousId,
      topK,
      strategy,
      location,
    });

    return res.status(200).json({
      success: true,
      data: result.products || [],
      source: result.source || "popular",
      signals: result.signals || [],
      sections: result.sections || {},
      weights: result.weights || {},
      count: (result.products || []).length,
    });
  } catch (err) {
    console.error("[Controller] recommend failed:", err.message, err.stack);

    return res.status(503).json({
      success: false,
      message: "Recommendations are temporarily unavailable",
    });
  }
}

async function trackActivity(req, res) {
  try {
    const userId = resolveBuyerId(req);
    const anonymousId = resolveAnonymousId(req);

    const { product_id, event_type, search_query, event_id } = req.body || {};
    const normalizedEventType = String(event_type || "").trim().toLowerCase();

    if (!event_type) {
      return res.status(400).json({
        success: false,
        message: "event_type required",
      });
    }
    if (!ALLOWED_EVENTS.has(normalizedEventType)) {
      return res.status(400).json({ success: false, message: "Unsupported event_type" });
    }
    if (normalizedEventType === "search" && (!search_query || String(search_query).trim().length > 300)) {
      return res.status(400).json({ success: false, message: "A search query of at most 300 characters is required" });
    }

    if (!userId && !anonymousId) {
      return res.status(401).json({
        success: false,
        message: "Authentication or x-anonymous-id required",
      });
    }
    if (anonymousId && !UUID_PATTERN.test(String(anonymousId))) {
      return res.status(400).json({
        success: false,
        message: "x-anonymous-id must be a valid UUID",
      });
    }
    if (event_id && !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(String(event_id))) {
      return res.status(400).json({ success: false, message: "event_id must be a valid UUID" });
    }

    if (!product_id && normalizedEventType !== "search") {
      return res.status(400).json({
        success: false,
        message: "product_id required",
      });
    }
    if (
      product_id &&
      !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(
        String(product_id)
      )
    ) {
      return res.status(400).json({
        success: false,
        message: "product_id must be a valid product UUID",
      });
    }

    await service.trackActivity({
      userId,
      anonymousId,
      productId: product_id,
      eventType: normalizedEventType,
      searchQuery: search_query || null,
      eventId: event_id,
    });

    return res.status(200).json({
      success: true,
      message: "Activity tracked",
    });
  } catch (err) {
    console.error("[Controller] activity:", err.message);

    return res.status(500).json({
      success: false,
      message: "Unable to track activity",
    });
  }
}

async function mergeAnonymous(req, res) {
  try {
    const userId = resolveBuyerId(req);
    const anonymousId = resolveAnonymousId(req);

    if (!userId || !anonymousId) {
      return res.status(400).json({
        success: false,
        message: "Authenticated user and x-anonymous-id required",
      });
    }
    if (!UUID_PATTERN.test(String(anonymousId))) {
      return res.status(400).json({
        success: false,
        message: "x-anonymous-id must be a valid UUID",
      });
    }

    await service.mergeAnonymous({ userId, anonymousId });

    return res.status(200).json({ success: true });
  } catch (err) {
    console.error("[Controller] merge:", err.message);

    return res.status(500).json({
      success: false,
      message: "Unable to merge activity history",
    });
  }
}

async function healthCheck(req, res) {
  try {
    const result = await service.getHealth();
    return res.status(200).json({
      success: true,
      service: "recommendations",
      models_loaded: result.models_loaded,
      live_catalog_model: result.live_catalog_model === true,
      live_catalog_model_ready: result.live_catalog_model === true,
      supabase_connected: result.supabase_connected,
      database_schema_ready: result.database_schema_ready,
      active_products: result.active_products || 0,
      collaborative_items: result.collaborative_items || 0,
      collaborative_users: result.collaborative_users || 0,
      mapping_mode: result.mapping_mode,
      explicit_model_item_mappings: result.explicit_model_item_mappings || 0,
      legacy_model_item_mappings: result.legacy_model_item_mappings || 0,
      model_mapping_ready: result.model_mapping_ready,
      model_error: result.model_error,
      schema_warning: result.schema_warning,
      strategies: result.strategies || [],
    });
  } catch (err) {
    console.error("[Controller] recommendation health:", err.message);
    return res.status(503).json({
      success: false,
      service: "recommendations",
      message: "Supabase recommendation storage is unavailable",
    });
  }
}

module.exports = {
  getRecommendations,
  trackActivity,
  mergeAnonymous,
  healthCheck,
};
