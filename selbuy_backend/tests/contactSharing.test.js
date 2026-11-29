/**
 * Order contact sharing (proposal Section 4.15) - backend test cases
 * Run from selbuy_backend:   npm test
 * Uses the in-memory fake Supabase, no real database is touched.
 */
const test = require("node:test");
const assert = require("node:assert/strict");
const Module = require("node:module");
const path = require("node:path");
const { createFakeDb } = require("./fakeSupabase");

let current = null;
const fakeSupabaseModule = { createClient: () => ({ from: (t) => current.client.from(t) }) };
const originalLoad = Module._load;
Module._load = function (request, ...rest) {
  if (request === "@supabase/supabase-js") return fakeSupabaseModule;
  return originalLoad.call(this, request, ...rest);
};
process.env.SUPABASE_URL = "http://fake.local";
process.env.SUPABASE_SERVICE_ROLE_KEY = "fake";

const {
  attachSellerContacts,
  isContactShared,
  isIndividualSeller,
  safePhone,
} = require(path.join(__dirname, "..", "services", "contactSharing.js"));

const uuid = (n) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const SELLER_A = uuid(1);
const SELLER_B = uuid(2);
const SELLER_NO_PHONE = uuid(3);
const SELLER_BAD_PHONE = uuid(4);
const BUSINESS = uuid(5);
const NO_TYPE = uuid(6);

function setup() {
  current = createFakeDb({
    users: [
      { id: SELLER_A, name: "Ali", phone: "03001234567", email: "a@x.com", seller_type: "individual" },
      { id: SELLER_B, name: "Sara", phone: "+923211234567", email: "b@x.com", seller_type: "individual" },
      { id: SELLER_NO_PHONE, name: "No Phone", phone: null, seller_type: "individual" },
      { id: SELLER_BAD_PHONE, name: "Bad Phone", phone: "12345", seller_type: "individual" },
      { id: BUSINESS, name: "Mega Store", phone: "03111111111", seller_type: "business" },
      { id: NO_TYPE, name: "Unknown Type", phone: "03222222222", seller_type: null },
    ],
    products: [{ id: uuid(50), seller_id: SELLER_B }],
  });
}

const item = (sellerId, status, title = "Item") => ({
  product_id: uuid(99), seller_id: sellerId, seller_order_status: status, title,
});

/* ---------- isContactShared ---------- */
test("pending order: contact is not shared", () => {
  assert.equal(isContactShared("Pending", "pending"), false);
});

test("seller confirmed (processing / shipped / delivered): contact is shared", () => {
  for (const s of ["processing", "shipped", "delivered"]) assert.equal(isContactShared("Processing", s), true);
});

test("cancelled, returned or rejected: contact is never shared", () => {
  assert.equal(isContactShared("Cancelled", "processing"), false);
  assert.equal(isContactShared("Returned", "delivered"), false);
  assert.equal(isContactShared("Processing", "rejected"), false);
  assert.equal(isContactShared("Pending", "cancelled"), false);
});

test("older schema without seller_order_status falls back to the order status", () => {
  assert.equal(isContactShared("Confirmed", undefined), true);
  assert.equal(isContactShared("Pending", undefined), false);
});

/* ---------- safePhone ---------- */
test("safePhone accepts valid numbers and rejects junk", () => {
  assert.equal(safePhone("03001234567"), "03001234567");
  assert.equal(safePhone("+923001234567"), "+923001234567");
  assert.equal(safePhone("12345"), null);
  assert.equal(safePhone("0300abc4567"), null);
  assert.equal(safePhone(null), null);
  assert.equal(safePhone(""), null);
});

/* ---------- attachSellerContacts ---------- */
test("buyer sees no seller contact while the order is pending", async () => {
  setup();
  const [order] = await attachSellerContacts([{ id: "o1", status: "pending", items: [item(SELLER_A, "pending")] }]);
  assert.deepEqual(order.seller_contacts, []);
  assert.equal(order.contact_pending_sellers, 1);
});

test("buyer sees seller name and phone after the seller confirms", async () => {
  setup();
  const [order] = await attachSellerContacts([{ id: "o1", status: "processing", items: [item(SELLER_A, "processing", "Laptop")] }]);
  assert.equal(order.seller_contacts.length, 1);
  const c = order.seller_contacts[0];
  assert.equal(c.name, "Ali");
  assert.equal(c.phone, "03001234567");
  assert.equal(c.phone_available, true);
  assert.deepEqual(c.items, ["Laptop"]);
  assert.equal(c.email, undefined, "seller email must not be exposed");
  assert.equal(order.contact_pending_sellers, 0);
});

test("multi-seller order: only the seller who confirmed is shared", async () => {
  setup();
  const [order] = await attachSellerContacts([{
    id: "o1", status: "processing",
    items: [item(SELLER_A, "processing"), item(SELLER_B, "pending")],
  }]);
  assert.deepEqual(order.seller_contacts.map((c) => c.seller_id), [SELLER_A]);
  assert.equal(order.contact_pending_sellers, 1);
});

test("contact disappears when a confirmed order is cancelled", async () => {
  setup();
  const [order] = await attachSellerContacts([{ id: "o1", status: "Cancelled", items: [item(SELLER_A, "processing")] }]);
  assert.deepEqual(order.seller_contacts, []);
});

test("missing or invalid stored phone is never shown", async () => {
  setup();
  const [order] = await attachSellerContacts([{
    id: "o1", status: "processing",
    items: [item(SELLER_NO_PHONE, "processing"), item(SELLER_BAD_PHONE, "processing")],
  }]);
  assert.equal(order.seller_contacts.length, 2);
  for (const c of order.seller_contacts) {
    assert.equal(c.phone, null);
    assert.equal(c.phone_available, false);
  }
});

test("seller is resolved from the product when order_items has no seller_id", async () => {
  setup();
  const [order] = await attachSellerContacts([{
    id: "o1", status: "processing",
    items: [{ product_id: uuid(50), seller_id: null, seller_order_status: "shipped", title: "Book" }],
  }]);
  assert.equal(order.seller_contacts[0]?.name, "Sara");
  assert.equal(order.seller_contacts[0]?.phone, "+923211234567");
});

/* ---------- business sellers ---------- */
test("business seller's number is never shown, even after confirming", async () => {
  setup();
  const [order] = await attachSellerContacts([{ id: "o1", status: "Delivered", items: [item(BUSINESS, "delivered")] }]);
  assert.deepEqual(order.seller_contacts, []);
  assert.equal(order.contact_pending_sellers, 0, "no 'waiting for seller' note for business orders");
});

test("mixed order: individual seller shown, business seller hidden", async () => {
  setup();
  const [order] = await attachSellerContacts([{
    id: "o1", status: "processing",
    items: [item(BUSINESS, "processing"), item(SELLER_A, "processing")],
  }]);
  assert.deepEqual(order.seller_contacts.map((c) => c.seller_id), [SELLER_A]);
  assert.equal(order.contact_pending_sellers, 0);
});

test("seller without a seller_type is treated as business (hidden)", async () => {
  setup();
  const [order] = await attachSellerContacts([{ id: "o1", status: "processing", items: [item(NO_TYPE, "processing")] }]);
  assert.deepEqual(order.seller_contacts, []);
});

test("isIndividualSeller", () => {
  assert.equal(isIndividualSeller({ seller_type: "individual" }), true);
  assert.equal(isIndividualSeller({ seller_type: "Individual" }), true);
  assert.equal(isIndividualSeller({ seller_type: "business" }), false);
  assert.equal(isIndividualSeller({ seller_type: null }), false);
  assert.equal(isIndividualSeller(undefined), false);
});
