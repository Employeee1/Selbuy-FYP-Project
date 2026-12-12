const { BIDDING_ENABLED } = require("../config/features");
/**
 * Selbuy Hybrid Recommendation Service
 * ------------------------------------
 * Proposal ke mutabiq hybrid approach:
 *   1. Content-Based Filtering  -> category, condition, price range, listing type,
 *                                  location aur title/description keywords
 *   2. Item-Based Collaborative -> item-to-item cosine similarity (Sarwar et al.)
 *      Filtering                   jo Selbuy ke apne views/saves/cart/purchases se banti hai
 *   3. Popularity (cold start)  -> views + last 7 din ka trending activity
 *
 * Mapping fix: pehle ALS model RetailRocket dataset par trained tha, jiske item IDs
 * Selbuy ke product UUIDs se kabhi match nahi ho sakte the (recommendation_item_mappings
 * hamesha khali rehti thi). Ab collaborative filtering seedha Selbuy ke product UUIDs par
 * chalti hai, is liye kisi mapping table ki zaroorat nahi.
 *
 * Optional: agar FastAPI ML service (/recommend/live) chal rahi ho to uska score bhi
 * blend ho jata hai. Service band ho to sab kuch phir bhi kaam karta hai.
 */
const { createClient } = require("@supabase/supabase-js");
const { randomUUID } = require("crypto");

const supabaseUrl = process.env.SUPABASE_URL;
const supabaseKey =
  process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_SERVICE_KEY;

let supabase = null;
if (supabaseUrl && supabaseKey) {
  supabase = createClient(supabaseUrl, supabaseKey);
  console.log("[Recommendation] Supabase initialized");
} else {
  console.warn("[Recommendation] Supabase credentials missing. Database features disabled.");
}

const ML_URL = (
  process.env.ML_SERVICE_URL || process.env.ML_URL || "http://127.0.0.1:8000"
).replace(/\/+$/, "");
const ML_KEY = process.env.ML_INTERNAL_KEY || "";
const ML_ENABLED = String(process.env.ML_ENABLED ?? "true").toLowerCase() !== "false";
const ML_TIMEOUT_MS = Number(process.env.ML_TIMEOUT_MS) || 2500;
const ML_RETRY_AFTER_MS = 60_000;

const PRODUCT_FIELDS =
  "id, title, price, images, location, description, category, condition, is_auction, seller_id, views, created_at";

const EVENT_WEIGHTS = {
  view: 1,
  dwell: 1.5,
  click: 1,
  search: 2,
  compare: 1.5,
  review: 1,
  wishlist: 3,
  bid: 3,
  add_to_cart: 4,
  purchase: 5,
  wishlist_remove: 0,
  compare_remove: 0,
  remove_from_cart: 0,
};
const EVENT_ALIASES = {
  wishlist_add: "wishlist",
  addtocart: "add_to_cart",
  click_view: "click",
  search_query: "search",
  transaction: "purchase",
  guest_view: "view",
};
// Ye events "strong intent" hain: in products ko dobara recommend nahi karte.
const OWNED_EVENTS = new Set(["purchase", "add_to_cart", "wishlist"]);
const STRATEGIES = new Set(["hybrid", "content", "collaborative", "cf", "als", "popular"]);
const STOP_WORDS = new Set([
  "and", "are", "for", "from", "has", "have", "with", "the", "this", "that", "new",
  "used", "good", "best", "size", "item", "condition", "sale", "price", "only", "very",
  "all", "you", "your", "our", "not", "can", "will", "one",
]);
const MISSING_SCHEMA_CODES = new Set(["42P01", "42703", "PGRST200", "PGRST204", "PGRST205"]);
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const HISTORY_LIMIT = 300;
const DECAY_HALF_LIFE_DAYS = 21;
// Popularity share for a shopper WITH history. The offline weights were tuned on REES46,
// which has no titles/descriptions, so content was under-measured there and popularity got
// 0.5-0.6. On Selbuy that hides the categories a returning shopper actually browses. Cold-start
// users (no history) still get pure popularity through alpha below.
const PERSONAL_POPULARITY_SHARE = Math.min(1, Math.max(0, Number(process.env.REC_PERSONAL_POPULARITY_SHARE ?? 0.2)));
const CF_WINDOW_DAYS = 120;
// "Session intent": products the shopper opened in the last few minutes. Without this, a long
// older history (or one noisy CF link) outweighs the product they just clicked, and the shelf
// shows nothing related to it.
const SESSION_WINDOW_MS = Math.max(60_000, Number(process.env.REC_SESSION_WINDOW_MIN || 30) * 60_000);
const SESSION_SEEDS = 3;
const SESSION_SEED_FACTORS = [1, 0.6, 0.35];
const SESSION_BOOST = Math.min(1, Math.max(0, Number(process.env.REC_SESSION_BOOST ?? 0.6)));
const CF_CACHE_MS = 5 * 60_000;
// "Shoppers who liked X also liked Y" needs several shoppers behind it. With only one or two
// people, a pair is coincidence (one demo user browsing a necklace and then a wardrobe), not taste.
const CF_MIN_SUPPORT = Math.max(1, Number(process.env.REC_CF_MIN_SUPPORT) || 2);
// Significance weighting: a pair backed by n shoppers keeps n / (n + shrink) of its score.
const CF_SHRINK = Math.max(0, Number(process.env.REC_CF_SHRINK ?? 3));
// Collaborative signal for a category the shopper has shown no interest in is damped:
// necklace -> watch/bangles is a real link, necklace -> wardrobe almost never is.
const CF_OFF_CATEGORY_FACTOR = Math.min(1, Math.max(0, Number(process.env.REC_CF_OFF_CATEGORY ?? 0.25)));

/* ------------------------------------------------------------------ */
/* Helpers                                                            */
/* ------------------------------------------------------------------ */

function database() {
  if (!supabase) throw new Error("Supabase service credentials are not configured");
  return supabase;
}

function normalizeEventType(eventType) {
  const type = String(eventType || "").trim().toLowerCase();
  return EVENT_ALIASES[type] || type;
}

function getEventWeight(eventType) {
  const type = normalizeEventType(eventType);
  return Object.prototype.hasOwnProperty.call(EVENT_WEIGHTS, type) ? EVENT_WEIGHTS[type] : 1;
}

function timeOf(value) {
  const t = new Date(value || 0).getTime();
  return Number.isFinite(t) ? t : 0;
}

function decay(createdAt, now = Date.now()) {
  const t = timeOf(createdAt);
  if (!t) return 0.5;
  const ageDays = Math.max(0, (now - t) / 86_400_000);
  return Math.pow(0.5, ageDays / DECAY_HALF_LIFE_DAYS);
}

function tokenize(value) {
  return (
    String(value || "")
      .toLowerCase()
      .match(/[a-z0-9]{3,}/g)
      ?.filter((token) => !STOP_WORDS.has(token)) || []
  );
}

function normalizeText(value) {
  return String(value || "").trim().toLowerCase();
}

function isUsedCondition(condition) {
  return /used|second|refurb|like-?\s?new|fair/i.test(String(condition || ""));
}

function priceBand(price) {
  const value = Number(price);
  if (!Number.isFinite(value) || value <= 0) return null;
  return Math.round(Math.log2(value + 1));
}

function cityOf(location) {
  return normalizeText(String(location || "").split(",").map((s) => s.trim()).filter(Boolean).pop());
}

/** Max-normalize a Map of scores to the 0..1 range. */
function normalizeScores(scores) {
  let max = 0;
  for (const value of scores.values()) if (value > max) max = value;
  const result = new Map();
  if (max <= 0) return result;
  for (const [key, value] of scores) if (value > 0) result.set(key, value / max);
  return result;
}

async function safeQuery(label, promise) {
  try {
    const { data, error } = await promise;
    if (error) {
      if (!MISSING_SCHEMA_CODES.has(error.code)) {
        console.warn(`[Recommendation] ${label} lookup failed:`, error.message);
      }
      return [];
    }
    return data || [];
  } catch (error) {
    console.warn(`[Recommendation] ${label} lookup failed:`, error.message);
    return [];
  }
}

/* ------------------------------------------------------------------ */
/* Optional ML service (circuit breaker so an offline service never   */
/* slows recommendations down)                                        */
/* ------------------------------------------------------------------ */

let mlUnavailableUntil = 0;

async function callML(path, { method = "GET", body } = {}) {
  if (!ML_ENABLED) throw new Error("ML service disabled (ML_ENABLED=false)");
  if (Date.now() < mlUnavailableUntil) throw new Error("ML service recently unreachable; skipping");

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), ML_TIMEOUT_MS);
  try {
    const response = await fetch(`${ML_URL}${path}`, {
      method,
      headers: {
        "Content-Type": "application/json",
        ...(ML_KEY ? { "x-internal-key": ML_KEY } : {}),
      },
      body: body ? JSON.stringify(body) : undefined,
      signal: controller.signal,
    });
    if (!response.ok) {
      const detail = await response.text().catch(() => "");
      throw new Error(`ML service returned ${response.status}${detail ? `: ${detail}` : ""}`);
    }
    return await response.json();
  } catch (error) {
    mlUnavailableUntil = Date.now() + ML_RETRY_AFTER_MS;
    throw error;
  } finally {
    clearTimeout(timer);
  }
}

/* ------------------------------------------------------------------ */
/* Activity write / merge                                             */
/* ------------------------------------------------------------------ */

async function ensureGuest(client, anonymousId) {
  if (!anonymousId) return;
  const { error } = await client
    .from("guests")
    .upsert({ id: anonymousId, last_seen: new Date().toISOString() }, { onConflict: "id" });
  if (error) {
    throw new Error(`Guest record could not be created: ${error.message}`);
  }
}

async function trackActivity({
  userId,
  anonymousId,
  productId,
  eventType,
  searchQuery,
  eventId = randomUUID(),
}) {
  const client = database();
  const type = normalizeEventType(eventType);
  const row = {
    product_id: productId || null,
    event_type: type,
    search_query: searchQuery || null,
    event_id: eventId,
    created_at: new Date().toISOString(),
  };
  if (userId) row.user_id = userId;
  else if (anonymousId) row.anonymous_id = anonymousId;
  else throw new Error("Authenticated user or anonymous ID is required");

  const { error } = await client.from("interactions").insert(row);
  if (!error || error.code === "23505") return;

  console.warn("[Recommendation] interactions insert failed; trying user_activities:", error.message);
  if (!userId && anonymousId) await ensureGuest(client, anonymousId);

  const legacyRow = {
    user_id: userId || null,
    guest_id: userId ? null : anonymousId || null,
    activity_type: type === "wishlist" ? "wishlist_add" : type,
    query: searchQuery || null,
    product_id: productId || null,
    event_id: eventId,
    metadata: { event_id: eventId },
  };
  let { error: legacyError } = await client.from("user_activities").insert(legacyRow);
  if (legacyError?.code === "42703" || legacyError?.code === "PGRST204") {
    delete legacyRow.event_id;
    ({ error: legacyError } = await client.from("user_activities").insert(legacyRow));
  }
  if (!legacyError || legacyError.code === "23505") return;
  throw new Error(
    `Recommendation activity insert failed in interactions (${error.message}) and user_activities (${legacyError.message})`
  );
}

async function mergeAnonymous({ userId, anonymousId }) {
  if (!userId || !anonymousId) throw new Error("Authenticated user and anonymous ID are required");
  const client = database();

  const [interactionResult, activityResult, viewsResult] = await Promise.all([
    client
      .from("interactions")
      .update({ user_id: userId, anonymous_id: null })
      .eq("anonymous_id", anonymousId)
      .is("user_id", null),
    client
      .from("user_activities")
      .update({ user_id: userId, guest_id: null })
      .eq("guest_id", anonymousId)
      .is("user_id", null),
    client
      .from("guest_views")
      .update({ user_id: userId, guest_id: null })
      .eq("guest_id", anonymousId)
      .is("user_id", null),
  ]);

  const interactionError = interactionResult.error;
  const activityError = activityResult.error;
  if (interactionError) console.warn("[Recommendation] interactions merge failed:", interactionError.message);
  if (activityError) console.warn("[Recommendation] user_activities merge failed:", activityError.message);
  if (viewsResult.error && !MISSING_SCHEMA_CODES.has(viewsResult.error.code)) {
    console.warn("[Recommendation] guest_views merge failed:", viewsResult.error.message);
  }
  if (interactionError && activityError) {
    throw new Error(
      `Activity merge failed in interactions (${interactionError.message}) and user_activities (${activityError.message})`
    );
  }
  cfCache = null; // new links between items -> rebuild similarity matrix
}

/* ------------------------------------------------------------------ */
/* 1. Unified history (all tables where Selbuy stores signals)        */
/* ------------------------------------------------------------------ */

async function getActivityContext({ userId, anonymousId }) {
  if (!userId && !anonymousId) throw new Error("Authenticated user or anonymous ID is required");
  const client = database();

  const byOwner = (query, userKey, guestKey) =>
    userId ? query.eq(userKey, userId) : query.eq(guestKey, anonymousId).is(userKey, null);

  const [interactions, activities, cartRows, wishlistRows, viewRows, purchaseRows] = await Promise.all([
    safeQuery(
      "interactions history",
      byOwner(
        client
          .from("interactions")
          .select("product_id, event_type, search_query, created_at")
          .order("created_at", { ascending: false })
          .limit(HISTORY_LIMIT),
        "user_id",
        "anonymous_id"
      )
    ),
    safeQuery(
      "user_activities history",
      byOwner(
        client
          .from("user_activities")
          .select("product_id, activity_type, query, metadata, created_at")
          .order("created_at", { ascending: false })
          .limit(HISTORY_LIMIT),
        "user_id",
        "guest_id"
      )
    ),
    safeQuery(
      "cart state",
      userId
        ? client.from("cart").select("product_id, created_at").eq("user_id", userId).limit(200)
        : client.from("guest_cart").select("product_id, created_at").eq("guest_id", anonymousId).limit(200)
    ),
    safeQuery(
      "wishlist state",
      userId
        ? client.from("wishlist").select("product_id, created_at").eq("user_id", userId).limit(200)
        : client.from("guest_wishlist").select("product_id, created_at").eq("guest_id", anonymousId).limit(200)
    ),
    safeQuery(
      "guest_views history",
      userId
        ? client.from("guest_views").select("product_id, created_at").eq("user_id", userId)
            .order("created_at", { ascending: false }).limit(100)
        : client.from("guest_views").select("product_id, created_at").eq("guest_id", anonymousId)
            .order("created_at", { ascending: false }).limit(100)
    ),
    userId
      ? safeQuery(
          "purchase history",
          client
            .from("order_items")
            .select("product_id, created_at, orders!inner(buyer_id)")
            .eq("orders.buyer_id", userId)
            .order("created_at", { ascending: false })
            .limit(100)
        )
      : Promise.resolve([]),
  ]);

  const events = [
    ...interactions.map((e) => ({
      product_id: e.product_id ? String(e.product_id) : null,
      event_type: normalizeEventType(e.event_type),
      search_query: e.search_query || null,
      metadata: {},
      created_at: e.created_at,
    })),
    ...activities.map((e) => ({
      product_id: e.product_id ? String(e.product_id) : null,
      event_type: normalizeEventType(e.activity_type),
      search_query: e.query || null,
      metadata: e.metadata || {},
      created_at: e.created_at,
    })),
    ...viewRows.map((e) => ({
      product_id: String(e.product_id),
      event_type: "view",
      search_query: null,
      metadata: {},
      created_at: e.created_at,
    })),
  ].filter((e) => e.product_id || e.search_query);

  // Same action is often logged in 2 tables (interactions + user_activities): dedupe 30s window.
  events.sort((a, b) => timeOf(b.created_at) - timeOf(a.created_at));
  const lastSeen = new Map();
  const history = [];
  for (const event of events) {
    const key = `${event.product_id}|${event.event_type}|${normalizeText(event.search_query)}`;
    const t = timeOf(event.created_at);
    const previous = lastSeen.get(key);
    if (previous !== undefined && Math.abs(previous - t) < 30_000) continue;
    lastSeen.set(key, t);
    history.push(event);
  }

  // Current state tables (cart / wishlist / completed orders) are the ground truth.
  const hasEvent = (productId, type) =>
    history.some((e) => e.product_id === productId && e.event_type === type);
  const addState = (rows, type) => {
    for (const row of rows) {
      const productId = row.product_id ? String(row.product_id) : null;
      if (!productId || hasEvent(productId, type)) continue;
      history.push({
        product_id: productId,
        event_type: type,
        search_query: null,
        metadata: { from_state: true },
        created_at: row.created_at || new Date().toISOString(),
      });
    }
  };
  addState(purchaseRows, "purchase");
  addState(cartRows, "add_to_cart");
  addState(wishlistRows, "wishlist");

  history.sort((a, b) => timeOf(b.created_at) - timeOf(a.created_at));
  return {
    history: history.slice(0, HISTORY_LIMIT),
    cartIds: new Set(cartRows.map((r) => String(r.product_id))),
    wishlistIds: new Set(wishlistRows.map((r) => String(r.product_id))),
    purchasedIds: new Set(
      [...purchaseRows.map((r) => r.product_id), ...history.filter((e) => e.event_type === "purchase").map((e) => e.product_id)]
        .filter(Boolean)
        .map(String)
    ),
  };
}

/**
 * Converts raw history into per-product interest weights.
 * - Time decay (recent activity matters more)
 * - Removals cancel earlier adds (wishlist_remove cancels wishlist, etc.)
 */
function buildUserProfile(history) {
  const now = Date.now();
  const removedAt = new Map(); // `${productId}|wishlist` -> time
  for (const event of history) {
    if (!event.product_id) continue;
    const t = timeOf(event.created_at);
    const cancelled =
      event.event_type === "wishlist_remove" ? "wishlist"
        : event.event_type === "remove_from_cart" ? "add_to_cart"
          : event.event_type === "compare_remove" ? "compare" : null;
    if (!cancelled) continue;
    const key = `${event.product_id}|${cancelled}`;
    removedAt.set(key, Math.max(removedAt.get(key) || 0, t));
  }

  const itemWeights = new Map();
  const viewCounts = new Map();
  for (const event of history) {
    if (!event.product_id) continue;
    const type = event.event_type;
    const removal = removedAt.get(`${event.product_id}|${type}`);
    if (removal && timeOf(event.created_at) <= removal && !event.metadata?.from_state) continue;

    let weight = getEventWeight(type);
    if (type === "dwell") {
      weight *= Math.min(3, Math.max(0.5, Number(event.metadata?.duration_seconds || 0) / 20));
    }
    if (weight <= 0) continue;
    weight *= decay(event.created_at, now);
    itemWeights.set(event.product_id, (itemWeights.get(event.product_id) || 0) + weight);
    if (type === "view" || type === "click") {
      viewCounts.set(event.product_id, (viewCounts.get(event.product_id) || 0) + 1);
    }
  }
  // Cap a single product's influence so one item cannot dominate the whole profile.
  for (const [id, w] of itemWeights) itemWeights.set(id, Math.min(w, 10));

  const searchQueries = [
    ...new Set(history.map((e) => String(e.search_query || "").trim()).filter(Boolean)),
  ].slice(0, 5);

  // Most recent distinct products the shopper opened/acted on (history is newest first).
  const sessionSeeds = [];
  for (const event of history) {
    if (sessionSeeds.length >= SESSION_SEEDS) break;
    if (!event.product_id || getEventWeight(event.event_type) <= 0) continue;
    if (now - timeOf(event.created_at) > SESSION_WINDOW_MS) break;
    if (!itemWeights.has(event.product_id)) continue;
    if (sessionSeeds.includes(event.product_id)) continue;
    sessionSeeds.push(event.product_id);
  }

  return { itemWeights, viewCounts, searchQueries, sessionSeeds };
}

/* ------------------------------------------------------------------ */
/* 2. Content-based filtering                                         */
/* ------------------------------------------------------------------ */

function productFeatures(product) {
  const features = new Map();
  const add = (key, weight) => features.set(key, (features.get(key) || 0) + weight);

  const category = normalizeText(product.category);
  if (category) add(`cat:${category}`, 3);
  add(`cond:${isUsedCondition(product.condition) ? "used" : "new"}`, 1);
  add(`type:${product.is_auction ? "auction" : "fixed"}`, 0.5);
  const band = priceBand(product.price);
  if (band !== null) {
    add(`price:${band}`, 1.5);
    add(`price:${band - 1}`, 0.5);
    add(`price:${band + 1}`, 0.5);
  }
  const city = cityOf(product.location);
  if (city) add(`loc:${city}`, 0.5);

  const titleTokens = tokenize(product.title);
  const bodyTokens = tokenize(product.description).slice(0, 40);
  for (const t of titleTokens) add(`tok:${t}`, 1);
  for (const t of bodyTokens) add(`tok:${t}`, 0.3);
  return features;
}

function vectorNorm(vector) {
  let sum = 0;
  for (const v of vector.values()) sum += v * v;
  return Math.sqrt(sum);
}

function buildContentProfile(seedProducts, itemWeights, searchQueries) {
  const profile = new Map();
  for (const product of seedProducts) {
    const weight = itemWeights.get(String(product.id)) || 0;
    if (weight <= 0) continue;
    const features = productFeatures(product);
    const norm = vectorNorm(features) || 1;
    for (const [key, value] of features) {
      profile.set(key, (profile.get(key) || 0) + (weight * value) / norm);
    }
  }
  // Searches are strong intent: give them keyword + category weight.
  const totalWeight = [...itemWeights.values()].reduce((a, b) => a + b, 0);
  const searchWeight = Math.max(1, totalWeight * 0.25);
  for (const query of searchQueries) {
    for (const token of tokenize(query)) {
      profile.set(`tok:${token}`, (profile.get(`tok:${token}`) || 0) + searchWeight);
      profile.set(`cat:${token}`, (profile.get(`cat:${token}`) || 0) + searchWeight * 0.5);
    }
  }
  return profile;
}

function contentScore(profile, profileNorm, product) {
  if (!profileNorm) return 0;
  const features = productFeatures(product);
  // Category may be multi-word ("mobile phones"): also match each word to search tokens.
  for (const word of tokenize(product.category)) {
    features.set(`cat:${word}`, (features.get(`cat:${word}`) || 0) + 1);
  }
  const norm = vectorNorm(features);
  if (!norm) return 0;
  let dot = 0;
  for (const [key, value] of features) {
    const p = profile.get(key);
    if (p) dot += p * value;
  }
  return dot / (profileNorm * norm);
}

/* ------------------------------------------------------------------ */
/* 3. Item-based collaborative filtering (on Selbuy product UUIDs)     */
/* ------------------------------------------------------------------ */

let cfCache = null;

async function loadCollaborativeMatrix() {
  if (cfCache && Date.now() - cfCache.builtAt < CF_CACHE_MS) return cfCache;
  const client = database();
  const since = new Date(Date.now() - CF_WINDOW_DAYS * 86_400_000).toISOString();

  const [interactions, activities, purchases, wishlists, carts] = await Promise.all([
    safeQuery(
      "global interactions",
      client
        .from("interactions")
        .select("user_id, anonymous_id, product_id, event_type, created_at")
        .not("product_id", "is", null)
        .gte("created_at", since)
        .order("created_at", { ascending: false })
        .limit(8000)
    ),
    safeQuery(
      "global user_activities",
      client
        .from("user_activities")
        .select("user_id, guest_id, product_id, activity_type, created_at")
        .not("product_id", "is", null)
        .gte("created_at", since)
        .order("created_at", { ascending: false })
        .limit(8000)
    ),
    safeQuery(
      "global purchases",
      client
        .from("order_items")
        .select("product_id, created_at, orders!inner(buyer_id)")
        .order("created_at", { ascending: false })
        .limit(3000)
    ),
    safeQuery("global wishlist", client.from("wishlist").select("user_id, product_id, created_at").limit(3000)),
    safeQuery("global cart", client.from("cart").select("user_id, product_id, created_at").limit(3000)),
  ]);

  const actorItems = new Map(); // actor -> Map(productId -> weight)
  const trending = new Map(); // productId -> weighted events in the last 7 days
  const sevenDaysAgo = Date.now() - 7 * 86_400_000;

  const add = (actor, productId, type, createdAt) => {
    if (!actor || !productId) return;
    const weight = getEventWeight(type);
    if (weight <= 0) return;
    const id = String(productId);
    if (!actorItems.has(actor)) actorItems.set(actor, new Map());
    const items = actorItems.get(actor);
    // Implicit-feedback confidence: take the strongest signal, not a raw sum (stops view-spam)
    items.set(id, Math.max(items.get(id) || 0, weight));
    if (timeOf(createdAt) >= sevenDaysAgo) trending.set(id, (trending.get(id) || 0) + weight);
  };

  for (const e of interactions) add(e.user_id ? `u:${e.user_id}` : e.anonymous_id ? `g:${e.anonymous_id}` : null, e.product_id, normalizeEventType(e.event_type), e.created_at);
  for (const e of activities) add(e.user_id ? `u:${e.user_id}` : e.guest_id ? `g:${e.guest_id}` : null, e.product_id, normalizeEventType(e.activity_type), e.created_at);
  for (const e of purchases) add(e.orders?.buyer_id ? `u:${e.orders.buyer_id}` : null, e.product_id, "purchase", e.created_at);
  for (const e of wishlists) add(`u:${e.user_id}`, e.product_id, "wishlist", null);
  for (const e of carts) add(`u:${e.user_id}`, e.product_id, "add_to_cart", null);

  const itemNorms = new Map();
  const itemActors = new Map(); // productId -> Set(actor)
  for (const [actor, items] of actorItems) {
    for (const [id, w] of items) {
      itemNorms.set(id, (itemNorms.get(id) || 0) + w * w);
      if (!itemActors.has(id)) itemActors.set(id, new Set());
      itemActors.get(id).add(actor);
    }
  }
  for (const [id, sq] of itemNorms) itemNorms.set(id, Math.sqrt(sq));

  cfCache = { builtAt: Date.now(), actorItems, itemNorms, itemActors, trending };
  return cfCache;
}

/**
 * score(j) = Σ_i userWeight(i) · cos(i, j)
 * cos(i, j) = Σ_actors w(a,i)·w(a,j) / (‖i‖·‖j‖)
 */
function collaborativeScores(matrix, userItemWeights, selfActors) {
  const scores = new Map();
  const because = new Map(); // productId -> seed product that contributed most
  for (const [seedId, userWeight] of userItemWeights) {
    const actors = matrix.itemActors.get(seedId);
    const seedNorm = matrix.itemNorms.get(seedId);
    if (!actors || !seedNorm) continue;
    // candidate -> { sum of co-interaction weight, number of shoppers who touched both }
    const pairs = new Map();
    for (const actor of actors) {
      if (selfActors.has(actor)) continue;
      const items = matrix.actorItems.get(actor);
      const wSeed = items.get(seedId);
      for (const [candidateId, wCandidate] of items) {
        if (candidateId === seedId || userItemWeights.has(candidateId)) continue;
        const pair = pairs.get(candidateId) || { sum: 0, support: 0 };
        pair.sum += wSeed * wCandidate;
        pair.support += 1;
        pairs.set(candidateId, pair);
      }
    }
    for (const [candidateId, { sum, support }] of pairs) {
      if (support < CF_MIN_SUPPORT) continue; // too few shoppers: coincidence, not a pattern
      const norm = matrix.itemNorms.get(candidateId);
      if (!norm) continue;
      const confidence = support / (support + CF_SHRINK);
      const contribution = ((userWeight * sum) / (seedNorm * norm)) * confidence;
      scores.set(candidateId, (scores.get(candidateId) || 0) + contribution);
      const best = because.get(candidateId);
      if (!best || best.value < contribution) because.set(candidateId, { seedId, value: contribution });
    }
  }
  return { scores, because };
}

/* ------------------------------------------------------------------ */
/* Candidate generation                                               */
/* ------------------------------------------------------------------ */

function activeProducts() {
  const query = database().from("products").select(PRODUCT_FIELDS).eq("status", "active").gt("stock", 0);
  // Live bidding is an 8th-semester feature: keep auction listings out of recommendations until it is enabled.
  return BIDDING_ENABLED ? query : query.not("is_auction", "is", true);
}

async function getCandidatePool({ limit, categories, searchQueries, extraIds }) {
  const requests = [
    safeQuery(
      "popular candidates",
      activeProducts()
        .order("views", { ascending: false })
        .order("created_at", { ascending: false })
        .limit(Math.min(Math.max(limit * 25, 200), 600))
    ),
    safeQuery(
      "fresh candidates",
      activeProducts().order("created_at", { ascending: false }).limit(Math.min(limit * 10, 150))
    ),
  ];
  if (categories.length) {
    requests.push(
      safeQuery(
        "category candidates",
        activeProducts().in("category", categories).order("views", { ascending: false }).limit(300)
      )
    );
  }
  for (const query of searchQueries.slice(0, 3)) {
    const safe = query.slice(0, 80).replace(/[%_,()"\\]/g, " ").trim();
    if (!safe) continue;
    requests.push(
      safeQuery(
        "search candidates",
        activeProducts()
          .or(`title.ilike."%${safe}%",category.ilike."%${safe}%",description.ilike."%${safe}%"`)
          .order("views", { ascending: false })
          .limit(150)
      )
    );
  }
  const ids = [...extraIds].filter((id) => UUID_PATTERN.test(id)).slice(0, 300);
  if (ids.length) {
    requests.push(safeQuery("collaborative candidates", activeProducts().in("id", ids)));
  }

  const pool = new Map();
  for (const rows of await Promise.all(requests)) {
    for (const product of rows) pool.set(String(product.id), product);
  }
  return pool;
}

async function getPopularProducts(limit = 8, excludeIds = new Set()) {
  const { data, error } = await activeProducts()
    .order("views", { ascending: false })
    .order("created_at", { ascending: false })
    .limit(limit * 3 + excludeIds.size);
  if (error) throw new Error(`Popular product lookup failed: ${error.message}`);
  return (data || []).filter((p) => !excludeIds.has(String(p.id))).slice(0, limit);
}

async function getUserLocation(userId, explicitLocation) {
  const given = String(explicitLocation || "").trim();
  if (given || !userId) return given;
  const rows = await safeQuery(
    "profile location",
    database().from("users").select("address").eq("id", userId).limit(1)
  );
  const address = rows[0]?.address;
  if (!address) return "";
  if (typeof address === "object") return String(address.city || address.area || "").trim();
  return cityOf(address);
}

// Same values as selbuy_ml/artifacts/selbuy_model.json, used when the ML service is offline.
const DEFAULT_TRAINED_WEIGHTS = { content: 0.1, collaborative: 0.3, popularity: 0.6, source: "built-in (REES46-tuned)" };
let trainedWeightsCache = { value: null, fetchedAt: 0 };

/** Optional override for demos/experiments: REC_WEIGHTS=content,collaborative,popularity (e.g. 0.4,0.4,0.2) */
function weightsFromEnv() {
  const parts = String(process.env.REC_WEIGHTS || "").split(",").map(Number);
  if (parts.length !== 3 || parts.some((n) => !Number.isFinite(n) || n < 0) || parts[0] + parts[1] + parts[2] <= 0) return null;
  return { content: parts[0], collaborative: parts[1], popularity: parts[2], source: "REC_WEIGHTS override" };
}

/** Hybrid weights tuned offline on the REES46 dataset (selbuy_ml/artifacts/selbuy_model.json). */
async function getTrainedWeights() {
  const override = weightsFromEnv();
  if (override) return override;
  if (trainedWeightsCache.value && Date.now() - trainedWeightsCache.fetchedAt < 10 * 60_000) {
    return trainedWeightsCache.value;
  }
  try {
    const info = await callML("/model/info");
    const w = info?.hybrid_weights || {};
    const value = {
      content: Number(w.content) || 0,
      collaborative: Number(w.collaborative) || 0,
      popularity: Number(w.popularity) || 0,
      source: info?.model || "trained",
    };
    if (value.content + value.collaborative + value.popularity > 0) {
      trainedWeightsCache = { value, fetchedAt: Date.now() };
      return value;
    }
  } catch (error) {
    // ML service offline: fall through to defaults (no log spam; callML has a circuit breaker)
  }
  return trainedWeightsCache.value || DEFAULT_TRAINED_WEIGHTS;
}

function toModelProduct(p) {
  return {
    product_id: String(p.id),
    title: p.title || "",
    description: String(p.description || "").slice(0, 600),
    category: p.category || "",
    price: Number.isFinite(Number(p.price)) ? Number(p.price) : null,
    condition: p.condition || null,
    is_auction: typeof p.is_auction === "boolean" ? p.is_auction : null,
    location: p.location || null,
    views: Number(p.views) || 0,
  };
}

async function getLiveModelScores(candidates, itemWeights, searchQueries, limit, seedProducts = []) {
  try {
    const payload = await callML("/recommend/live", {
      method: "POST",
      body: {
        top_n: Math.min(candidates.length, Math.max(limit * 5, 40)),
        products: candidates.map(toModelProduct),
        profile_products: seedProducts.map(toModelProduct),
        // Net interest per product: time-decayed, and removals (wishlist/cart) already cancelled.
        interactions: [...itemWeights].slice(0, 150).map(([productId, weight]) => ({
          product_id: productId,
          event_type: "weighted",
          weight: Number(weight.toFixed(4)),
        })),
        search_queries: searchQueries,
      },
    });
    const scores = new Map();
    for (const item of payload?.recommendations || payload?.products || []) {
      const id = String(item?.product_id || item?.id || "");
      const score = Number(item?.score ?? item?.relevance ?? 0);
      if (id && Number.isFinite(score) && score > 0) scores.set(id, score);
    }
    return normalizeScores(scores);
  } catch (error) {
    if (!/recently unreachable|disabled/.test(error.message)) {
      console.warn("[Recommendation] Live ML model unavailable; hybrid continues without it:", error.message);
    }
    return new Map();
  }
}

/* ------------------------------------------------------------------ */
/* Main entry: hybrid ranking                                         */
/* ------------------------------------------------------------------ */

async function getRecommendations({
  userId,
  anonymousId,
  topK = 8,
  strategy = "hybrid",
  location = "",
}) {
  const limit = Math.min(Math.max(Number(topK) || 8, 1), 50);
  let chosen = String(strategy || "hybrid").toLowerCase();
  if (!STRATEGIES.has(chosen)) throw new Error(`Unsupported recommendation strategy: ${chosen}`);
  if (chosen === "als" || chosen === "cf") chosen = "collaborative"; // backward compatible names
  if (!userId && !anonymousId) throw new Error("Authenticated user or anonymous ID is required");

  const [context, userLocation] = await Promise.all([
    getActivityContext({ userId, anonymousId }),
    getUserLocation(userId, location),
  ]);
  const { history, cartIds, wishlistIds, purchasedIds } = context;
  const { itemWeights, viewCounts, searchQueries, sessionSeeds } = buildUserProfile(history);

  // Seed products (no stock filter: a sold-out item you bought still describes your taste)
  const seedIds = [...itemWeights.keys()].filter((id) => UUID_PATTERN.test(id)).slice(0, 150);
  const seedProducts = seedIds.length
    ? await safeQuery(
        "seed products",
        database().from("products").select(PRODUCT_FIELDS).in("id", seedIds)
      )
    : [];
  const seedById = new Map(seedProducts.map((p) => [String(p.id), p]));

  // ---- Collaborative component ----
  let cf = { scores: new Map(), because: new Map() };
  let trending = new Map();
  try {
    const matrix = await loadCollaborativeMatrix();
    trending = matrix.trending;
    if (chosen !== "content" && chosen !== "popular" && itemWeights.size) {
      const selfActors = new Set([userId && `u:${userId}`, anonymousId && `g:${anonymousId}`].filter(Boolean));
      cf = collaborativeScores(matrix, itemWeights, selfActors);
    }
  } catch (error) {
    console.warn("[Recommendation] Collaborative matrix unavailable:", error.message);
  }
  const topCfIds = [...cf.scores.entries()].sort((a, b) => b[1] - a[1]).slice(0, 200).map(([id]) => id);

  // ---- Candidate pool ----
  const categoryScores = new Map();
  for (const [id, weight] of itemWeights) {
    const category = seedById.get(id)?.category;
    if (category) categoryScores.set(category, (categoryScores.get(category) || 0) + weight);
  }
  const sessionProducts = sessionSeeds.map((id) => seedById.get(id)).filter(Boolean);
  const topCategories = [...new Set([
    ...sessionProducts.map((p) => p.category).filter(Boolean),
    ...[...categoryScores.entries()].sort((a, b) => b[1] - a[1]).slice(0, 6).map(([c]) => c),
  ])].slice(0, 8);
  const pool = await getCandidatePool({
    limit,
    categories: topCategories,
    searchQueries,
    extraIds: new Set(topCfIds),
  });

  const excluded = new Set([...purchasedIds, ...cartIds, ...wishlistIds]);
  // A cart/wishlist add that was later removed is no longer "owned": the shopper changed
  // their mind, so the product may be recommended again.
  const REMOVAL_OF = { add_to_cart: "remove_from_cart", wishlist: "wishlist_remove" };
  const stillOwned = (event) => {
    const removal = REMOVAL_OF[event.event_type];
    if (!removal) return true;
    return !history.some(
      (e) => e.product_id === event.product_id && e.event_type === removal &&
        timeOf(e.created_at) >= timeOf(event.created_at)
    );
  };
  for (const [id] of itemWeights) {
    const strongIntent = history.some(
      (e) => e.product_id === id && OWNED_EVENTS.has(e.event_type) && stillOwned(e)
    );
    if (strongIntent) excluded.add(id);
  }
  const candidates = [...pool.values()].filter(
    (p) => !excluded.has(String(p.id)) && (!userId || String(p.seller_id || "") !== String(userId))
  );

  // ---- Content component ----
  const profile = buildContentProfile(seedProducts, itemWeights, searchQueries);
  const profileNorm = vectorNorm(profile);
  const rawContent = new Map();
  if (chosen !== "collaborative" && chosen !== "popular") {
    for (const p of candidates) rawContent.set(String(p.id), contentScore(profile, profileNorm, p));
  }
  const content = normalizeScores(rawContent);
  const collaborative = normalizeScores(cf.scores);

  // ---- Session intent: similarity to the product(s) opened in the last minutes ----
  const sessionProfiles = chosen === "popular" || chosen === "collaborative"
    ? []
    : sessionProducts.map((p, i) => {
        const profile = productFeatures(p);
        return { product: p, profile, norm: vectorNorm(profile), factor: SESSION_SEED_FACTORS[i] || 0.3 };
      });
  const sessionScores = new Map(); // productId -> { value, seed }
  if (sessionProfiles.length) {
    for (const p of candidates) {
      let best = null;
      for (const s of sessionProfiles) {
        const value = contentScore(s.profile, s.norm, p) * s.factor;
        if (!best || value > best.value) best = { value, seed: s.product };
      }
      if (best && best.value > 0) sessionScores.set(String(p.id), best);
    }
  }

  // ---- Popularity component (cold start) ----
  const rawPopularity = new Map();
  for (const p of candidates) {
    const id = String(p.id);
    const ageDays = Math.max(0, (Date.now() - timeOf(p.created_at)) / 86_400_000);
    rawPopularity.set(
      id,
      Math.log1p(Math.max(0, Number(p.views) || 0)) +
        1.5 * Math.log1p(trending.get(id) || 0) +
        0.5 / (1 + ageDays / 14)
    );
  }
  const popularity = normalizeScores(rawPopularity);

  // ---- AI model service (FastAPI): TF-IDF content model + learned category priors ----
  const hasSignals = itemWeights.size > 0 || searchQueries.length > 0;
  const [ml, trained] = await Promise.all([
    hasSignals && chosen !== "popular" && chosen !== "collaborative" && candidates.length
      ? getLiveModelScores(candidates, itemWeights, searchQueries, limit, seedProducts)
      : Promise.resolve(new Map()),
    getTrainedWeights(),
  ]);

  // ---- Blend with the hybrid weights tuned offline ----
  // The tuned weights already contain a popularity share, so popularity is NOT added again.
  // alpha only ramps up personalisation for users with very little history (1-2 views):
  // 0 signals -> pure popularity (cold start), >= 3 weighted signals -> the trained hybrid.
  const signalStrength = [...itemWeights.values()].reduce((a, b) => a + b, 0) + searchQueries.length * 2;
  const alpha = chosen === "popular" ? 0 : Math.min(1, signalStrength / 3);
  const hasCf = collaborative.size > 0;
  const hasMl = ml.size > 0;
  let wContent = chosen === "collaborative" ? 0 : trained.content;
  let wCf = chosen === "content" ? 0 : trained.collaborative;
  let wPop = trained.popularity;
  if (!hasCf && chosen !== "collaborative") {
    // Too little co-interaction data yet (new marketplace / new listings): content takes CF's share.
    wContent += wCf;
    wCf = 0;
  }
  const total = wContent + wCf + wPop || 1;
  wContent /= total; wCf /= total; wPop /= total;
  // Returning shopper: cap popularity inside the personal blend so their own taste leads.
  if (chosen !== "popular" && wContent + wCf > 0 && wPop > PERSONAL_POPULARITY_SHARE) {
    const scale = (1 - PERSONAL_POPULARITY_SHARE) / (wContent + wCf);
    wContent *= scale;
    wCf *= scale;
    wPop = PERSONAL_POPULARITY_SHARE;
  }
  const city = cityOf(userLocation);

  const ranked = candidates.map((product) => {
    const id = String(product.id);
    const nodeContent = content.get(id) || 0;
    const m = ml.get(id) || 0;
    const c = hasMl ? 0.5 * nodeContent + 0.5 * m : nodeContent;
    // collaborative links into a category the shopper never touched are mostly noise
    const inInterest = !categoryScores.size || categoryScores.has(product.category);
    const f = (collaborative.get(id) || 0) * (inInterest ? 1 : CF_OFF_CATEGORY_FACTOR);
    const pop = popularity.get(id) || 0;
    const personal = wContent * c + wCf * f + wPop * pop;
    const locality = city && cityOf(product.location) === city ? 0.08 : 0;
    const seenPenalty = Math.min(0.3, (viewCounts.get(id) || 0) * 0.1);
    const session = sessionScores.get(id)?.value || 0;
    const score = alpha * personal + (1 - alpha) * pop + SESSION_BOOST * session + locality - seenPenalty;

    // Explanation: the strongest *personal* reason if there is a real one, otherwise "trending".
    const dominant = alpha > 0 && wCf > 0 && f >= 0.3 && f * wCf >= c * wContent && (session < 0.3 || f * wCf >= SESSION_BOOST * session)
      ? "collaborative"
      : session >= 0.3 && SESSION_BOOST > 0
        ? "session"
      : alpha > 0 && wContent > 0 && c >= 0.3
        ? "content"
        : alpha > 0 && wCf > 0 && f >= 0.3 ? "collaborative" : "popular";
    return {
      ...product,
      recommendation_score: Number(score.toFixed(4)),
      recommendation_components: {
        content: Number(nodeContent.toFixed(3)),
        ai_model: Number(m.toFixed(3)),
        collaborative: Number(f.toFixed(3)),
        popularity: Number(pop.toFixed(3)),
        session: Number(session.toFixed(3)),
      },
      _dominant: dominant,
    };
  });
  ranked.sort((a, b) => b.recommendation_score - a.recommendation_score);

  // ---- Diversity re-rank: avoid 8 items of the same category ----
  // Products the shopper already viewed come after every unseen product (same as the
  // offline evaluation, EXCLUDE_SEEN=True). They only fill the shelf if nothing else is left.
  const selected = [];
  const perCategory = new Map();
  const isSeen = (p) => viewCounts.has(String(p.id));
  const remaining = ranked.filter((p) => !isSeen(p));
  const seenFallback = ranked.filter(isSeen);
  while (selected.length < limit && (remaining.length || seenFallback.length)) {
    if (!remaining.length) remaining.push(...seenFallback.splice(0));
    let bestIndex = 0;
    let bestValue = -Infinity;
    for (let i = 0; i < Math.min(remaining.length, limit * 6); i += 1) {
      const category = normalizeText(remaining[i].category);
      // Gentle on the shopper's own categories (they asked for those), stricter on the rest.
      const decayBase = categoryScores.has(remaining[i].category) ? 0.95 : 0.85;
      const value = remaining[i].recommendation_score * Math.pow(decayBase, perCategory.get(category) || 0);
      if (value > bestValue) { bestValue = value; bestIndex = i; }
    }
    const [pick] = remaining.splice(bestIndex, 1);
    const category = normalizeText(pick.category);
    perCategory.set(category, (perCategory.get(category) || 0) + 1);
    selected.push(pick);
  }

  // ---- Top up so the shelf is never empty ----
  if (selected.length < limit) {
    const taken = new Set([...selected.map((p) => String(p.id)), ...excluded]);
    try {
      const fill = await getPopularProducts(limit - selected.length, taken);
      selected.push(...fill.map((p) => ({ ...p, recommendation_score: 0, _dominant: "popular" })));
    } catch (error) {
      console.warn("[Recommendation] Popular top-up failed:", error.message);
    }
  }

  // ---- Explanations ----
  const firstSearch = searchQueries[0];
  const products = selected.map(({ _dominant, ...product }) => {
    let reason = "Trending on Selbuy";
    if (_dominant === "session") {
      const seed = sessionScores.get(String(product.id))?.seed;
      reason = seed ? `Similar to "${seed.title}" you just viewed` : "Similar to items you viewed";
    } else if (_dominant === "collaborative") {
      const seed = seedById.get(cf.because.get(String(product.id))?.seedId);
      reason = seed ? `Shoppers who liked "${seed.title}" also liked this` : "Popular with shoppers like you";
    } else if (_dominant === "content") {
      const matchedSearch = firstSearch && tokenize(firstSearch).some((t) =>
        tokenize(`${product.title} ${product.category}`).includes(t));
      if (matchedSearch) reason = `Matches your search "${firstSearch}"`;
      else if (product.category && categoryScores.has(product.category)) reason = `Because you're interested in ${product.category}`;
      else reason = "Similar to items you viewed";
    }
    return { ...product, recommendation_source: _dominant, recommendation_reason: reason };
  });

  const sections = products.reduce((acc, p) => {
    acc[p.recommendation_source] = (acc[p.recommendation_source] || 0) + 1;
    return acc;
  }, {});

  return {
    products,
    source: alpha === 0 || !hasSignals ? "popular" : chosen === "hybrid" ? "hybrid" : chosen,
    signals: seedIds,
    sections,
    weights: {
      personalization: Number(alpha.toFixed(2)),
      content: Number(wContent.toFixed(2)),
      collaborative: Number(wCf.toFixed(2)),
      popularity: Number(wPop.toFixed(2)),
      ai_model_used: hasMl,
      weights_source: trained.source,
    },
  };
}

/* ------------------------------------------------------------------ */
/* Health                                                             */
/* ------------------------------------------------------------------ */

async function getHealth() {
  const client = database();
  const [interactionsCheck, activitiesCheck, catalogCheck] = await Promise.all([
    client.from("interactions").select("id, user_id, anonymous_id, product_id, event_type, created_at").limit(1),
    client.from("user_activities").select("id, user_id, guest_id, product_id, activity_type, created_at").limit(1),
    client.from("products").select("id", { count: "exact", head: true }).eq("status", "active"),
  ]);
  const missing = [];
  if (interactionsCheck.error) missing.push("interactions");
  if (activitiesCheck.error) missing.push("user_activities");

  let matrixInfo = { items: 0, actors: 0 };
  try {
    const matrix = await loadCollaborativeMatrix();
    matrixInfo = { items: matrix.itemNorms.size, actors: matrix.actorItems.size };
  } catch (error) {
    console.warn("[Recommendation] Health: CF matrix failed:", error.message);
  }

  let ml = { models_loaded: false, live_catalog_model: false };
  try {
    mlUnavailableUntil = 0; // health check always retries
    ml = { ...(await callML("/health")) };
  } catch (error) {
    ml.model_error = error.message;
  }

  return {
    ...ml,
    strategies: ["hybrid", "content", "collaborative", "popular"],
    supabase_connected: !catalogCheck.error,
    active_products: catalogCheck.count || 0,
    database_schema_ready: missing.length === 0,
    ...(missing.length ? { schema_warning: `Missing tables: ${missing.join(", ")}` } : {}),
    collaborative_items: matrixInfo.items,
    collaborative_users: matrixInfo.actors,
    // Native item-based CF uses Selbuy product UUIDs directly: no external ID mapping needed.
    mapping_mode: "native_selbuy_product_ids",
    model_mapping_ready: true,
    explicit_model_item_mappings: 0,
    legacy_model_item_mappings: 0,
  };
}

module.exports = {
  trackActivity,
  mergeAnonymous,
  getRecommendations,
  getPopularProducts,
  getHealth,
  // exported for tests
  _internal: { buildUserProfile, collaborativeScores, contentScore, buildContentProfile, normalizeEventType },
};
