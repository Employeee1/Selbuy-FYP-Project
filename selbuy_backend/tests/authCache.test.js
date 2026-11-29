/**
 * Auth/permission cache: fewer database round trips, but writes still take effect at once.
 * Run from selbuy_backend:   npm test
 */
const test = require("node:test");
const assert = require("node:assert/strict");
const Module = require("node:module");
const { EventEmitter } = require("node:events");
const { createFakeDb } = require("./fakeSupabase");

let current = null;
let queries = [];
const fakeSupabaseModule = {
  createClient: () => ({
    from: (t) => { queries.push(t); return current.client.from(t); },
  }),
};
const originalLoad = Module._load;
Module._load = function (request, ...rest) {
  if (request === "@supabase/supabase-js") return fakeSupabaseModule;
  return originalLoad.call(this, request, ...rest);
};
process.env.SUPABASE_URL = "http://fake.local";
process.env.SUPABASE_SERVICE_ROLE_KEY = "fake";
process.env.JWT_SECRET = "test-secret";

const jwt = require("jsonwebtoken");
const auth = require("../middleware/auth");

const SELLER = "00000000-0000-4000-8000-000000000001";
const ADMIN = "00000000-0000-4000-8000-000000000002";

function setup() {
  auth.clearAuthCache();
  queries = [];
  current = createFakeDb({
    users: [
      { id: SELLER, name: "Seller", email: "s@x.com", role: "seller", seller_type: "individual", status: "active" },
      { id: ADMIN, name: "Admin", email: "a@x.com", role: "admin", status: "active" },
    ],
    rbac_pages: [{ id: 1, key: "orders", active: true }],
    rbac_actions: [{ id: 1, key: "view" }],
    role_permissions: [{ role: "seller", page_id: 1, action_id: 1, allowed: true }],
    user_permissions: [],
  });
}

// fakeSupabase's .single() support: emulate by returning first row
function call(middleware, userId, method = "GET") {
  return new Promise((resolve) => {
    const req = { method, headers: { authorization: `Bearer ${jwt.sign({ id: userId }, "test-secret")}` } };
    const res = new EventEmitter();
    res.statusCode = 200;
    res.status = (code) => { res.statusCode = code; return res; };
    res.json = (body) => { resolve({ req, res, body, passed: false }); return res; };
    middleware(req, res, () => resolve({ req, res, passed: true }));
  });
}

test("second request reuses the cached user (no extra users query)", async () => {
  setup();
  const a = await call(auth.protect, SELLER);
  assert.equal(a.passed, true);
  const before = queries.filter((t) => t === "users").length;
  const b = await call(auth.protect, SELLER);
  assert.equal(b.passed, true);
  assert.equal(queries.filter((t) => t === "users").length, before, "cached user should be reused");
});

test("permissions are cached between requests", async () => {
  setup();
  const { req } = await call(auth.protect, SELLER);
  await new Promise((r) => auth.requirePermission("orders", "view")(req, { status: () => ({ json: r }) }, r));
  const count = queries.length;
  await new Promise((r) => auth.requirePermission("orders", "view")(req, { status: () => ({ json: r }) }, r));
  assert.equal(queries.length, count, "no new permission queries on the second check");
});

test("an admin write clears every cache, so blocking a user applies immediately", async () => {
  setup();
  assert.equal((await call(auth.protect, SELLER)).passed, true);
  // admin blocks the seller (any non-GET request by an admin)
  const admin = await call(auth.protect, ADMIN, "PUT");
  current.db.tables.users.find((u) => u.id === SELLER).status = "blocked";
  admin.res.emit("finish");
  const after = await call(auth.protect, SELLER);
  assert.equal(after.passed, false);
  assert.equal(after.res.statusCode, 403);
});

test("a user's own write clears only their cache", async () => {
  setup();
  assert.equal((await call(auth.protect, SELLER)).passed, true);
  const w = await call(auth.protect, SELLER, "PATCH");
  current.db.tables.users.find((u) => u.id === SELLER).name = "Renamed";
  w.res.emit("finish");
  const again = await call(auth.protect, SELLER);
  assert.equal(again.req.user.name, "Renamed");
});
