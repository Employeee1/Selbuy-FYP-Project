// Must stay in sync with selbuy_frontend/src/lib/categories.ts (the store menu and seller form).
const CATEGORY_NAMES = [
  "Mobile Phones",
  "Vehicles",
  "Property For Sale",
  "Property For Rent",
  "Electronics & Home Appliances",
  "Bikes",
  "Business, Industrial & Agriculture",
  "Services",
  "Jobs",
  "Animals",
  "Furniture & Home Decor",
  "Fashion & Beauty",
  "Books, Sports & Hobbies",
  "Kids",
  "Laptops & PCs",
  "Cameras",
];

const byLower = new Map(CATEGORY_NAMES.map((name) => [name.toLowerCase(), name]));

/** Returns the canonical category name, or null if it is not one of the store categories. */
function normalizeCategory(value) {
  if (typeof value !== "string") return null;
  return byLower.get(value.trim().toLowerCase()) || null;
}

module.exports = { CATEGORY_NAMES, normalizeCategory };
