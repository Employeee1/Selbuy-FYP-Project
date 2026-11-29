/**
 * Selbuy hybrid recommendation - backend test cases
 * Run from selbuy_backend:   node --test tests/
 * (uses Node's built-in test runner and an in-memory fake Supabase, no real database is touched)
 */
const test = require("node:test");
const assert = require("node:assert/strict");
const Module = require("node:module");
const path = require("node:path");
const { createFakeDb } = require("./fakeSupabase");

/* ---------- wire the fake database in place of @supabase/supabase-js ---------- */
let current = null;
const fakeSupabaseModule = { createClient: () => ({ from: (t) => current.client.from(t) }) };
const originalLoad = Module._load;
Module._load = function (request, ...rest) {
  if (request === "@supabase/supabase-js") return fakeSupabaseModule;
  return originalLoad.call(this, request, ...rest);
};
process.env.SUPABASE_URL = "http://fake.local";
process.env.SUPABASE_SERVICE_ROLE_KEY = "fake";
process.env.ML_ENABLED = "false";
delete process.env.REC_WEIGHTS;

const SERVICE = path.join(__dirname, "..", "services", "recommendationService.js");
const CONTROLLER = path.join(__dirname, "..", "controllers", "recommendationController.js");

/** fresh module per test so the 5-minute CF cache never leaks between tests */
function freshService() {
  delete require.cache[require.resolve(SERVICE)];
  delete require.cache[require.resolve(CONTROLLER)];
  return require(SERVICE);
}

/* ---------- test data ---------- */
const uuid = (n) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const GUEST = uuid(900);
const BUYER = uuid(901);
const SELLER = uuid(902);
const OTHER_USERS = [uuid(911), uuid(912), uuid(913), uuid(914)];
const now = Date.now();
const iso = (daysAgo = 0) => new Date(now - daysAgo * 86_400_000).toISOString();

function makeProduct(n, title, category, price, views, extra = {}) {
  return {
    id: uuid(n), title, category, price, views, condition: "New",
    seller_id: uuid(800), status: "active", stock: 1, location: "Islamabad",
    description: "", images: [], created_at: iso(30), ...extra,
  };
}

const P = {
  iphone: makeProduct(1, "Apple iPhone 13 128GB", "Mobile Phones", 180000, 40, { condition: "Used" }),
  samsung: makeProduct(2, "Samsung Galaxy S22 smartphone", "Mobile Phones", 150000, 35),
  redmi: makeProduct(3, "Xiaomi Redmi Note 12 phone", "Mobile Phones", 55000, 20),
  hp: makeProduct(4, "HP EliteBook 840 laptop core i7", "Laptops", 120000, 60),
  dell: makeProduct(5, "Dell Latitude 7490 laptop", "Laptops", 95000, 30, { condition: "Used" }),
  sofa: makeProduct(6, "Wooden 5 seater sofa set", "Furniture", 70000, 200),
  table: makeProduct(7, "Dining table with 6 chairs", "Furniture", 45000, 150),
  book: makeProduct(8, "Clean Code by Robert Martin book", "Books", 2500, 10),
  cover: makeProduct(9, "Silicone back cover for iPhone 13", "Mobile Accessories", 1500, 5),
  soldOut: makeProduct(10, "Samsung Galaxy A52 phone", "Mobile Phones", 60000, 90, { stock: 0 }),
  inactive: makeProduct(11, "Old Nokia phone", "Mobile Phones", 3000, 999, { status: "inactive" }),
  mine: makeProduct(12, "My own Pixel 7 phone", "Mobile Phones", 90000, 500, { seller_id: SELLER }),
};

function setup(overrides = {}) {
  current = createFakeDb({
    products: Object.values(P).map((p) => ({ ...p })),
    interactions: [], user_activities: [], cart: [], guest_cart: [], wishlist: [],
    guest_wishlist: [], guest_views: [], order_items: [], users: [], guests: [],
    ...overrides,
  });
  return freshService();
}

const ev = (owner, product, type, daysAgo = 0, query = null) => ({
  ...(owner.startsWith("u:") ? { user_id: owner.slice(2), anonymous_id: null } : { user_id: null, anonymous_id: owner.slice(2) }),
  product_id: product ? product.id : null, event_type: type, search_query: query, created_at: iso(daysAgo),
});
const idsOf = (result) => result.products.map((p) => p.id);

/* ================================================================== */
/* A. Pure scoring functions                                          */
/* ================================================================== */
test("TC-B01 purchase signal weighs more than a view", () => {
  const { _internal } = setup();
  const { itemWeights } = _internal.buildUserProfile([
    { product_id: "a", event_type: "view", created_at: iso(0), metadata: {} },
    { product_id: "b", event_type: "purchase", created_at: iso(0), metadata: {} },
  ]);
  assert.ok(itemWeights.get("b") > itemWeights.get("a"));
});

test("TC-B02 wishlist_remove cancels the earlier wishlist signal", () => {
  const { _internal } = setup();
  const { itemWeights } = _internal.buildUserProfile([
    { product_id: "a", event_type: "wishlist_remove", created_at: iso(0), metadata: {} },
    { product_id: "a", event_type: "wishlist", created_at: iso(1), metadata: {} },
  ]);
  assert.equal(itemWeights.has("a"), false);
});

test("TC-B03 older activity decays (21-day half-life)", () => {
  const { _internal } = setup();
  const { itemWeights } = _internal.buildUserProfile([
    { product_id: "new", event_type: "view", created_at: iso(0), metadata: {} },
    { product_id: "old", event_type: "view", created_at: iso(21), metadata: {} },
  ]);
  assert.ok(Math.abs(itemWeights.get("old") / itemWeights.get("new") - 0.5) < 0.01);
});

test("TC-B04 one product's influence is capped (view spam)", () => {
  const { _internal } = setup();
  const spam = Array.from({ length: 50 }, () => ({ product_id: "a", event_type: "purchase", created_at: iso(0), metadata: {} }));
  assert.equal(_internal.buildUserProfile(spam).itemWeights.get("a"), 10);
});

test("TC-B05 event name aliases are normalised", () => {
  const { _internal } = setup();
  assert.equal(_internal.normalizeEventType("wishlist_add"), "wishlist");
  assert.equal(_internal.normalizeEventType("transaction"), "purchase");
  assert.equal(_internal.normalizeEventType("ADDTOCART"), "add_to_cart");
});

test("TC-B06 item-based CF: 'users who viewed X also viewed Y'", () => {
  const { _internal } = setup();
  const matrix = {
    actorItems: new Map([
      ["u:1", new Map([["x", 1], ["y", 1]])],
      ["u:2", new Map([["x", 1], ["y", 1], ["z", 1]])],
      ["u:me", new Map([["x", 1], ["self-only", 5]])],
    ]),
    itemActors: new Map([["x", new Set(["u:1", "u:2", "u:me"])], ["y", new Set(["u:1", "u:2"])], ["z", new Set(["u:2"])], ["self-only", new Set(["u:me"])]]),
    itemNorms: new Map([["x", Math.sqrt(3)], ["y", Math.sqrt(2)], ["z", 1], ["self-only", 5]]),
  };
  const { scores } = _internal.collaborativeScores(matrix, new Map([["x", 1]]), new Set(["u:me"]));
  assert.ok(scores.get("y") > 0, "y is co-viewed by 2 other users, so it gets a CF score");
  assert.equal(scores.has("z"), false, "z is co-viewed by only 1 user (below CF_MIN_SUPPORT = 2): coincidence, not a pattern");
  assert.equal(scores.has("self-only"), false, "user's own history must not create CF links");
  assert.equal(scores.has("x"), false, "seed item itself is not recommended");
});

/* ================================================================== */
/* B. End-to-end hybrid ranking (getRecommendations)                   */
/* ================================================================== */
test("TC-B07 cold-start guest gets popular, active, in-stock products", async () => {
  const svc = setup();
  const r = await svc.getRecommendations({ anonymousId: GUEST, topK: 4 });
  assert.equal(r.source, "popular");
  assert.equal(r.products.length, 4);
  const ids = idsOf(r);
  assert.ok(!ids.includes(P.soldOut.id), "stock 0 must not be recommended");
  assert.ok(!ids.includes(P.inactive.id), "inactive listing must not be recommended");
  assert.ok(ids.includes(P.sofa.id) && ids.includes(P.table.id), "highest-viewed products lead");
});

test("TC-B08 guest who viewed phones gets phones, with a reason", async () => {
  const svc = setup({
    interactions: [ev(`g:${GUEST}`, P.iphone, "view"), ev(`g:${GUEST}`, P.samsung, "view")],
  });
  const r = await svc.getRecommendations({ anonymousId: GUEST, topK: 4 });
  assert.equal(r.source, "hybrid");
  assert.equal(r.products[0].category, "Mobile Phones");
  assert.match(r.products[0].recommendation_reason, /Mobile Phones|viewed|Shoppers/);
  assert.equal(r.weights.personalization, 0.67);
});

test("TC-B09 search query pulls matching products to the top", async () => {
  const svc = setup({ interactions: [ev(`g:${GUEST}`, null, "search", 0, "laptop")] });
  const r = await svc.getRecommendations({ anonymousId: GUEST, topK: 3 });
  const top2 = r.products.slice(0, 2).map((p) => p.category);
  assert.deepEqual(top2, ["Laptops", "Laptops"]);
  assert.match(r.products[0].recommendation_reason, /laptop/);
});

test("TC-B10 items in cart, wishlist, or already bought are not recommended", async () => {
  const svc = setup({
    interactions: [ev(`u:${BUYER}`, P.iphone, "view")],
    cart: [{ user_id: BUYER, product_id: P.samsung.id, created_at: iso(0) }],
    wishlist: [{ user_id: BUYER, product_id: P.redmi.id, created_at: iso(0) }],
    order_items: [{ product_id: P.hp.id, created_at: iso(2), orders: { buyer_id: BUYER } }],
  });
  const ids = idsOf(await svc.getRecommendations({ userId: BUYER, topK: 8 }));
  for (const p of [P.samsung, P.redmi, P.hp]) assert.ok(!ids.includes(p.id), `${p.title} should be excluded`);
});

test("TC-B11 a seller never sees their own listing", async () => {
  const svc = setup({ interactions: [ev(`u:${SELLER}`, P.iphone, "view")] });
  const ids = idsOf(await svc.getRecommendations({ userId: SELLER, topK: 8 }));
  assert.ok(!ids.includes(P.mine.id));
});

test("TC-B12 collaborative filtering crosses categories (phone -> phone cover)", async () => {
  const interactions = [ev(`g:${GUEST}`, P.iphone, "view")];
  for (const u of OTHER_USERS) {
    interactions.push(ev(`u:${u}`, P.iphone, "view"), ev(`u:${u}`, P.cover, "add_to_cart"));
  }
  const svc = setup({ interactions });
  const r = await svc.getRecommendations({ anonymousId: GUEST, topK: 4 });
  const cover = r.products.find((p) => p.id === P.cover.id);
  assert.ok(cover, "phone cover should be recommended via co-interactions");
  // The cover reaches the shelf through CF even though the guest never touched "Mobile Accessories".
  assert.ok(cover.recommendation_components.collaborative > 0, "cover gets a collaborative score from co-interactions");
  // Off-category CF is damped (CF_OFF_CATEGORY_FACTOR = 0.25), so it is not the dominant reason on its own.
  assert.equal(cover.recommendation_source, "popular");
  assert.ok(r.weights.collaborative > 0);
});

test("TC-B13 shelf is always filled even with a tiny catalogue", async () => {
  const svc = setup({ products: [P.sofa, P.book].map((p) => ({ ...p })) });
  const r = await svc.getRecommendations({ anonymousId: GUEST, topK: 2 });
  assert.equal(r.products.length, 2);
});

test("TC-B14 diversity: results are not all from one category", async () => {
  const many = Array.from({ length: 20 }, (_, i) => makeProduct(100 + i, `Phone model ${i}`, "Mobile Phones", 50000 + i * 1000, 10));
  const svc = setup({
    products: [...many, P.hp, P.dell, P.sofa].map((p) => ({ ...p })),
    interactions: [ev(`g:${GUEST}`, many[0], "view")],
  });
  const cats = new Set((await svc.getRecommendations({ anonymousId: GUEST, topK: 8 })).products.map((p) => p.category));
  assert.ok(cats.size >= 2, `only ${[...cats]} returned`);
});

test("TC-B15 product removed from cart can be recommended again", async () => {
  const svc = setup({
    interactions: [
      ev(`g:${GUEST}`, P.samsung, "view", 0.01),
      ev(`g:${GUEST}`, P.samsung, "add_to_cart", 0.005),
      ev(`g:${GUEST}`, P.samsung, "remove_from_cart", 0),
      ev(`g:${GUEST}`, P.iphone, "view", 0),
    ],
  });
  // topK 20 = whole catalogue: the phone must be allowed back (after unseen items)
  const ids = idsOf(await svc.getRecommendations({ anonymousId: GUEST, topK: 20 }));
  assert.ok(ids.includes(P.samsung.id), "removed-from-cart phone is still hidden forever");
});

test("TC-B15b product the shopper just viewed is not recommended back first", async () => {
  const svc = setup({ interactions: [ev(`g:${GUEST}`, P.dell, "view")] });
  const ids = idsOf(await svc.getRecommendations({ anonymousId: GUEST, topK: 4 }));
  assert.ok(!ids.includes(P.dell.id), "already-viewed Dell came back in 'Recommended for you'");
});

test("TC-B15c one single view gives partial personalisation (cold-start ramp)", async () => {
  const svc = setup({ interactions: [ev(`g:${GUEST}`, P.dell, "view")] });
  const r = await svc.getRecommendations({ anonymousId: GUEST, topK: 4 });
  assert.equal(r.weights.personalization, 0.33);
  assert.ok(r.products.some((p) => p.category === "Laptops"), "a related laptop should already appear");
});

test("TC-B15d a product clicked just now gets related items even with a long older history", async () => {
  // Shopper browsed phones and furniture over the last days, then clicks a laptop now.
  const interactions = [];
  for (const d of [1, 2, 3, 4, 5]) {
    interactions.push(ev(`g:${GUEST}`, P.iphone, "view", d), ev(`g:${GUEST}`, P.samsung, "view", d + 0.1));
    interactions.push(ev(`g:${GUEST}`, P.sofa, "view", d + 0.2), ev(`g:${GUEST}`, P.table, "view", d + 0.3));
  }
  interactions.push(ev(`g:${GUEST}`, P.dell, "view", 0));
  const svc = setup({ interactions });
  const r = await svc.getRecommendations({ anonymousId: GUEST, topK: 4 });
  const top2 = r.products.slice(0, 2).map((p) => p.id);
  assert.ok(top2.includes(P.hp.id), `the other laptop should be near the top, got ${r.products.map((p) => p.title)}`);
  const hp = r.products.find((p) => p.id === P.hp.id);
  assert.match(hp.recommendation_reason, /Dell Latitude 7490 laptop|Laptops/);
});

test("TC-B16 works when the FastAPI ML service is down (fallback)", async () => {
  process.env.ML_ENABLED = "true";
  process.env.ML_SERVICE_URL = "http://127.0.0.1:9";
  try {
    // 3 views at different times = enough history for full personalisation
    const svc = setup({ interactions: [0, 0.1, 0.2].map((d) => ev(`g:${GUEST}`, P.dell, "view", d)) });
    const r = await svc.getRecommendations({ anonymousId: GUEST, topK: 4 });
    assert.equal(r.weights.ai_model_used, false);
    assert.equal(r.products[0].id, P.hp.id, "the other laptop should lead");
  } finally {
    process.env.ML_ENABLED = "false";
  }
});

test("TC-B17 ML service scores and trained weights are blended when it is up", async () => {
  process.env.ML_ENABLED = "true";
  const realFetch = global.fetch;
  const calls = [];
  global.fetch = async (url, opts) => {
    calls.push(String(url));
    const body = String(url).endsWith("/model/info")
      ? { model: "test-model", hybrid_weights: { content: 0.1, collaborative: 0.3, popularity: 0.6 } }
      : { recommendations: JSON.parse(opts.body).products.map((p, i) => ({ product_id: p.product_id, score: 1 / (i + 1) })) };
    return { ok: true, json: async () => body, text: async () => "" };
  };
  try {
    const svc = setup({ interactions: [ev(`g:${GUEST}`, P.dell, "view")] });
    const r = await svc.getRecommendations({ anonymousId: GUEST, topK: 4 });
    assert.equal(r.weights.ai_model_used, true);
    assert.equal(r.weights.weights_source, "test-model");
    assert.ok(calls.some((u) => u.endsWith("/recommend/live")));
  } finally {
    global.fetch = realFetch;
    process.env.ML_ENABLED = "false";
  }
});

/* ================================================================== */
/* C. Activity tracking & guest -> account merge                      */
/* ================================================================== */
test("TC-B18 trackActivity stores the event for a guest", async () => {
  const svc = setup();
  await svc.trackActivity({ anonymousId: GUEST, productId: P.book.id, eventType: "wishlist_add" });
  const row = current.db.tables.interactions[0];
  assert.equal(row.anonymous_id, GUEST);
  assert.equal(row.event_type, "wishlist");
});

test("TC-B19 trackActivity falls back to user_activities if interactions table is missing", async () => {
  const svc = setup({ interactions: undefined });
  delete current.db.tables.interactions;
  await svc.trackActivity({ userId: BUYER, productId: P.book.id, eventType: "view" });
  assert.equal(current.db.tables.user_activities.length, 1);
});

test("TC-B20 guest history is merged into the account after login", async () => {
  const svc = setup({ interactions: [0, 0.1, 0.2].map((d) => ev(`g:${GUEST}`, P.hp, "view", d)) });
  await svc.mergeAnonymous({ userId: BUYER, anonymousId: GUEST });
  const r = await svc.getRecommendations({ userId: BUYER, topK: 3 });
  assert.equal(r.source, "hybrid");
  assert.equal(r.products[0].category, "Laptops");
});

/* ================================================================== */
/* D. API validation (controller)                                     */
/* ================================================================== */
function call(handler, req) {
  return new Promise((resolve) => {
    const res = { code: 200, status(c) { this.code = c; return this; }, json(b) { resolve({ code: this.code, body: b }); } };
    handler({ query: {}, body: {}, headers: {}, cookies: {}, ...req }, res);
  });
}

test("TC-B21 API rejects bad requests with clear status codes", async () => {
  setup();
  const ctrl = require(CONTROLLER);
  assert.equal((await call(ctrl.getRecommendations, {})).code, 401);
  assert.equal((await call(ctrl.getRecommendations, { headers: { "x-anonymous-id": "abc" } })).code, 400);
  assert.equal((await call(ctrl.getRecommendations, { headers: { "x-anonymous-id": GUEST }, query: { n: "0" } })).code, 400);
  assert.equal((await call(ctrl.getRecommendations, { headers: { "x-anonymous-id": GUEST }, query: { strategy: "random" } })).code, 400);
  assert.equal((await call(ctrl.trackActivity, { headers: { "x-anonymous-id": GUEST }, body: { event_type: "hack", product_id: P.book.id } })).code, 400);
  assert.equal((await call(ctrl.trackActivity, { headers: { "x-anonymous-id": GUEST }, body: { event_type: "view" } })).code, 400);
  assert.equal((await call(ctrl.trackActivity, { headers: { "x-anonymous-id": GUEST }, body: { event_type: "view", product_id: "1 OR 1=1" } })).code, 400);
});

test("TC-B22 API returns products, source and weights for a valid guest", async () => {
  setup({ interactions: [ev(`g:${GUEST}`, P.iphone, "view")] });
  const ctrl = require(CONTROLLER);
  const { code, body } = await call(ctrl.getRecommendations, { headers: { "x-anonymous-id": GUEST }, query: { n: "5" } });
  assert.equal(code, 200);
  assert.equal(body.success, true);
  assert.equal(body.count, 5);
  assert.ok(["hybrid", "popular"].includes(body.source));
  assert.ok("content" in body.weights);
});
