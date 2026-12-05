const { normalizeCategory, CATEGORY_NAMES } = require("./categories");

const MAX_PRICE = 100_000_000; // Rs. 10 crore
const MAX_IMAGES = 8;
const MAX_AUCTION_DAYS = 30;

const isHttpUrl = (v) => {
  try {
    const u = new URL(v);
    return u.protocol === "https:" || u.protocol === "http:";
  } catch {
    return false;
  }
};

/**
 * Validates product fields. With partial=true only the fields that are present are checked
 * (used for updates). Returns { error } or { data } with cleaned values.
 */
function validateProductFields(body, { partial = false } = {}) {
  const has = (k) => Object.prototype.hasOwnProperty.call(body, k) && body[k] !== undefined;
  const need = (k) => !partial || has(k);
  const data = {};

  if (need("title")) {
    if (typeof body.title !== "string" || body.title.trim().length < 3 || body.title.trim().length > 120)
      return { error: "Title must be between 3 and 120 characters" };
    data.title = body.title.trim();
  }
  if (has("description") && body.description !== null) {
    if (typeof body.description !== "string" || body.description.length > 5000)
      return { error: "Description must be text of 5000 characters or fewer" };
    data.description = body.description.trim();
  }
  if (need("price")) {
    const price = Number(body.price);
    if (!Number.isFinite(price) || price <= 0 || price > MAX_PRICE)
      return { error: `Price must be greater than 0 and at most Rs. ${MAX_PRICE.toLocaleString("en-PK")}` };
    data.price = Math.round(price * 100) / 100;
  }
  if (has("old_price")) {
    if (body.old_price === null || body.old_price === "") {
      data.old_price = null;
    } else {
      const oldPrice = Number(body.old_price);
      if (!Number.isFinite(oldPrice) || oldPrice <= 0 || oldPrice > MAX_PRICE)
        return { error: "Original price must be a positive amount" };
      const price = data.price ?? Number(body.price);
      if (Number.isFinite(price) && oldPrice <= price)
        return { error: "Original (crossed-out) price must be higher than the selling price" };
      data.old_price = Math.round(oldPrice * 100) / 100;
    }
  }
  if (need("category")) {
    const category = normalizeCategory(body.category);
    if (!category) return { error: `Choose a valid category (${CATEGORY_NAMES.slice(0, 4).join(", ")}, ...)` };
    data.category = category;
  }
  if (has("condition")) {
    const condition = String(body.condition || "").trim().toLowerCase();
    if (!["new", "used", "pre-owned", "preowned", "refurbished"].includes(condition))
      return { error: "Condition must be New, Used or Refurbished" };
    data.condition = condition === "preowned" || condition === "pre-owned" ? "used" : condition;
  }
  if (has("location")) {
    if (typeof body.location !== "string" || body.location.trim().length > 120)
      return { error: "Location must be 120 characters or fewer" };
    data.location = body.location.trim();
  }
  if (need("images")) {
    const images = body.images;
    if (!Array.isArray(images) || images.length === 0) return { error: "At least one product image is required" };
    if (images.length > MAX_IMAGES) return { error: `You can add up to ${MAX_IMAGES} images` };
    if (images.some((img) => typeof img !== "string" || img.length > 2048 || !isHttpUrl(img.trim())))
      return { error: "Product images must be uploaded image links" };
    data.images = images.map((img) => img.trim());
  }
  if (has("is_auction")) {
    if (typeof body.is_auction !== "boolean") return { error: "is_auction must be true or false" };
    data.is_auction = body.is_auction;
  }
  if (has("auction_end") && body.auction_end !== null && body.auction_end !== "") {
    const end = new Date(body.auction_end);
    const now = Date.now();
    if (Number.isNaN(end.getTime()) || end.getTime() <= now + 60 * 60 * 1000)
      return { error: "Auction must end at least 1 hour from now" };
    if (end.getTime() > now + MAX_AUCTION_DAYS * 86_400_000)
      return { error: `Auction can run for at most ${MAX_AUCTION_DAYS} days` };
    data.auction_end = end.toISOString();
  }
  if (has("stock")) {
    const stock = Number(body.stock);
    if (!Number.isInteger(stock) || stock < 1 || stock > 100000)
      return { error: "Stock must be a whole number between 1 and 100,000" };
    data.stock = stock;
  }
  return { data };
}

module.exports = { validateProductFields, MAX_PRICE };
