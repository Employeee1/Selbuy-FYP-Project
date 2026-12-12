/**
 * Typo-tolerant search ("Did you mean") - backend test cases
 * Run from selbuy_backend:   npm test
 * Only the pure functions are tested; no database is touched.
 */
const test = require("node:test");
const assert = require("node:assert/strict");
const Module = require("node:module");

const originalLoad = Module._load;
Module._load = function (request, ...rest) {
  if (request === "@supabase/supabase-js") return { createClient: () => ({}) };
  return originalLoad.call(this, request, ...rest);
};
process.env.SUPABASE_URL = process.env.SUPABASE_URL || "http://fake.local";
process.env.SUPABASE_SERVICE_ROLE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY || "fake";

const { tokenize, buildVocabulary, editDistance, correctQuery } = require("../services/searchCorrection");

const vocab = buildVocabulary([
  { title: "Apple iPhone 14 Pro 128GB", category: "Mobile Phones", description: "Black colour, original box" },
  { title: "Apple iPhone 13", category: "Mobile Phones", description: "" },
  { title: "Samsung Galaxy S23 Ultra", category: "Mobile Phones", description: "PTA approved" },
  { title: "Dell Latitude 7490 Laptop", category: "Laptops", description: "Core i7, 16GB RAM" },
  { title: "HP EliteBook laptop", category: "Laptops", description: "" },
  { title: "Wooden Wardrobe", category: "Furniture & Home Decor", description: "Solid wood" },
  { title: "Massey Ferguson 135 Tractor", category: "Business, Industrial & Agriculture", description: "" },
  { title: "Sony LED TV 43 inch", category: "TV & Video", description: "" },
  { title: "School backpack", category: "Bags", description: "" },
  { title: "Toyota car for rent", category: "Cars", description: "" },
  { title: "Gift card", category: "Vouchers", description: "" },
  { title: "Gift card 500", category: "Vouchers", description: "" },
]);

const fix = (q) => correctQuery(q, vocab).corrected;

test("tokenize splits into lower-case words", () => {
  assert.deepEqual(tokenize("iPhone 14 Pro-Max!"), ["iphone", "14", "pro", "max"]);
  assert.deepEqual(tokenize("   "), []);
});

test("edit distance counts insert, delete, change and swap as one edit", () => {
  assert.equal(editDistance("iphone", "iphone"), 0);
  assert.equal(editDistance("ipone", "iphone"), 1);     // missing letter
  assert.equal(editDistance("samsng", "samsung"), 1);   // missing letter
  assert.equal(editDistance("labtop", "laptop"), 1);    // wrong letter
  assert.equal(editDistance("iphnoe", "iphone"), 1);    // two letters swapped
  assert.equal(editDistance("tractr", "tractor"), 1);
  assert.equal(editDistance("abc", "xyzxyz", 2), 3);    // stops early past the limit
});

test("common misspellings are corrected to product words", () => {
  assert.equal(fix("ipone"), "iphone");
  assert.equal(fix("samsng"), "samsung");
  assert.equal(fix("labtop"), "laptop");
  assert.equal(fix("iphnoe"), "iphone");
  assert.equal(fix("wadrobe"), "wardrobe");
  assert.equal(fix("wardorbe"), "wardrobe");
  assert.equal(fix("tractr"), "tractor");
});

test("each word of a longer query is corrected on its own", () => {
  assert.equal(fix("samsng galaxy"), "samsung galaxy");
  assert.equal(fix("ipone 14 pro"), "iphone 14 pro");
  assert.equal(fix("dell labtop"), "dell laptop");
});

test("correct and partial words are left as typed", () => {
  const result = correctQuery("iphone", vocab);
  assert.equal(result.changed, false);
  assert.equal(fix("iphon"), "iphon");       // part of "iphone": the search already finds it
  assert.equal(fix("black"), "black");       // only in a description, still a real word
  assert.equal(fix("wood"), "wood");
});

test("short words and words with digits are never changed", () => {
  assert.equal(fix("tv"), "tv");
  assert.equal(fix("hp"), "hp");
  assert.equal(fix("led"), "led");
  assert.equal(fix("128gb"), "128gb");
  assert.equal(fix("7490"), "7490");
});

test("a word with nothing close stays as typed", () => {
  const result = correctQuery("zebra", vocab);
  assert.equal(result.corrected, "zebra");
  assert.equal(result.changed, false);
});

test("changed is reported only when a word was replaced", () => {
  assert.equal(correctQuery("ipone", vocab).changed, true);
  assert.deepEqual(correctQuery("ipone case", vocab).words, ["iphone", "case"]);
});

test("a letter typed twice is dropped before other fixes", () => {
  assert.equal(fix("carr"), "car");         // not "card", even though "card" is in more listings
});

test("words of up to 7 letters get at most one edit", () => {
  assert.equal(fix("urgent"), "urgent");    // "rent" is two edits away: not changed
});
