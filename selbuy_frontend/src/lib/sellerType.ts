export type SellerType = "individual" | "business";

/**
 * Seller type of the signed-in seller, read from the saved user (login returns seller_type).
 * Same rule as the Products page: anything other than "business" counts as an individual seller.
 */
export function getSellerType(user?: { seller_type?: string | null } | null): SellerType {
  let u = user;
  if (u === undefined) {
    try { u = JSON.parse(localStorage.getItem("user") || "null"); } catch { u = null; }
  }
  return String(u?.seller_type || "").toLowerCase() === "business" ? "business" : "individual";
}

export const isIndividualSeller = (user?: { seller_type?: string | null } | null) => getSellerType(user) === "individual";

/** Role text shown under the user's name: sellers show their type ("Business seller" / "Individual seller"). */
export function roleLabel(user?: { role?: string | null; seller_type?: string | null } | null): string {
  const role = String(user?.role || "").trim();
  if (role.toLowerCase() !== "seller") return role;
  return getSellerType(user) === "business" ? "Business seller" : "Individual seller";
}
