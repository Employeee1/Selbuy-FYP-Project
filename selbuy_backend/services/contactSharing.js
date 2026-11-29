/**
 * Order contact sharing (FYP proposal, Section 4.15 — Phase 1).
 *
 * Until in-app chat arrives in Phase 2, the buyer and the seller see each
 * other's phone numbers only after the seller has confirmed the order.
 *
 * Rules:
 *  - "Confirmed" means the seller accepted their part of the order, i.e. the
 *    seller's items are in processing, shipped or delivered.
 *  - Nothing is shared while an order is pending, or once it is cancelled,
 *    rejected or returned.
 *  - Contact is shared per seller: in a cart order with two sellers, the buyer
 *    only sees the seller(s) who have confirmed.
 *  - A phone number is only shared if it passes the same validation used at
 *    checkout. An invalid stored value is treated as "no phone".
 *  - Only INDIVIDUAL sellers' numbers are shown to buyers (used-item resale,
 *    where buyer and seller meet for inspection and handover). Business
 *    sellers follow the normal order workflow and their number is never
 *    shown. A seller with no seller_type is treated as business (hidden).
 */
const supabase = require("../config/supabase");
const { normalizePhone } = require("../validators/common");

const SHARED_ITEM_STATUSES = new Set(["processing", "shipped", "delivered"]);
const SHARED_ORDER_STATUSES = new Set(["confirmed", "processing", "shipped", "delivered"]);
const BLOCKED_ORDER_STATUSES = new Set(["cancelled", "canceled", "returned", "rejected"]);

const lower = (value) => String(value || "").trim().toLowerCase();

/** Only individual sellers share their phone with buyers. */
const isIndividualSeller = (user) => lower(user?.seller_type) === "individual";

/**
 * Whether contact details may be shown for one seller's part of an order.
 * itemStatus is order_items.seller_order_status. Older schemas don't have that
 * column, so fall back to the order status when it is missing.
 */
function isContactShared(orderStatus, itemStatus) {
  if (BLOCKED_ORDER_STATUSES.has(lower(orderStatus))) return false;
  if (itemStatus === undefined || itemStatus === null || itemStatus === "") {
    return SHARED_ORDER_STATUSES.has(lower(orderStatus));
  }
  return SHARED_ITEM_STATUSES.has(lower(itemStatus));
}

/** Returns the phone only if it is a valid number, otherwise null. */
function safePhone(value) {
  if (typeof value !== "string") return null;
  return normalizePhone(value);
}

const isMissingColumn = (error) => ["42703", "PGRST204"].includes(error?.code);

/** Loads id, name and phone for the given users. Works when the phone column doesn't exist yet. */
async function fetchContactUsers(userIds) {
  const ids = [...new Set((userIds || []).filter(Boolean).map(String))];
  if (!ids.length) return new Map();
  let { data, error } = await supabase.from("users").select("id, name, phone, seller_type").in("id", ids);
  if (isMissingColumn(error)) {
    ({ data, error } = await supabase.from("users").select("id, name, phone").in("id", ids));
  }
  if (isMissingColumn(error)) {
    ({ data, error } = await supabase.from("users").select("id, name").in("id", ids));
  }
  if (error) throw error;
  return new Map((data || []).map((user) => [String(user.id), user]));
}

/**
 * Adds seller_contacts to each order (proposal Section 4.15).
 * An INDIVIDUAL seller's name and registered phone appear only after that
 * seller has confirmed the order, and disappear again if the order is
 * cancelled/returned. Business sellers are never included.
 * contact_pending_sellers counts individual sellers who haven't confirmed yet.
 */
async function attachSellerContacts(orders) {
  const list = (orders || []).filter(Boolean);
  if (!list.length) return list;

  // Older order_items rows may have no seller_id: resolve it from the product.
  const productIdsWithoutSeller = [...new Set(list.flatMap((order) =>
    (order.items || []).filter((item) => !item.seller_id && item.product_id).map((item) => item.product_id)
  ))];
  const sellerByProduct = new Map();
  if (productIdsWithoutSeller.length) {
    const { data, error } = await supabase
      .from("products")
      .select("id, seller_id")
      .in("id", productIdsWithoutSeller);
    if (error) throw error;
    for (const product of data || []) sellerByProduct.set(String(product.id), product.seller_id);
  }

  const allSellerIds = new Set();
  const plans = list.map((order) => {
    const groups = new Map();
    for (const item of order.items || []) {
      const sellerId = item.seller_id || sellerByProduct.get(String(item.product_id)) || null;
      if (!sellerId) continue;
      const key = String(sellerId);
      const group = groups.get(key) || { sellerId: key, shared: true, items: [] };
      // Every item of this seller in the order must be confirmed.
      group.shared = group.shared && isContactShared(order.status, item.seller_order_status);
      group.items.push(item.title || item.product_name || "Product");
      groups.set(key, group);
    }
    for (const group of groups.values()) allSellerIds.add(group.sellerId);
    return { order, groups: [...groups.values()] };
  });

  // seller_type is needed for every seller to tell individual from business.
  const usersById = await fetchContactUsers([...allSellerIds]);

  return plans.map(({ order, groups }) => {
    // Business sellers are left out completely: no number, no "pending" note.
    const individualGroups = groups.filter((group) => isIndividualSeller(usersById.get(group.sellerId)));
    const sellerContacts = individualGroups
      .filter((group) => group.shared)
      .map((group) => {
        const seller = usersById.get(group.sellerId);
        const phone = safePhone(seller?.phone);
        return {
          seller_id: group.sellerId,
          name: seller?.name || "Seller",
          phone,
          phone_available: Boolean(phone),
          items: group.items,
        };
      });
    return {
      ...order,
      seller_contacts: sellerContacts,
      contact_pending_sellers: individualGroups.length - sellerContacts.length,
    };
  });
}

module.exports = {
  attachSellerContacts,
  isIndividualSeller,
  isContactShared,
  safePhone,
  fetchContactUsers,
  SHARED_ITEM_STATUSES,
};
