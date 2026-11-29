import { getAuthHeaders } from "./anonymousId";
import { API_BASE } from "../lib/api";

const API = `${API_BASE}/recommendations`;

export type EventType =
  | "view"
  | "add_to_cart"
  | "wishlist"
  | "purchase"
  | "search"
  | "click"
  | "compare"
  | "bid"
  | "review";

/**
 * Product khulne par:      trackActivity(product.id, "view")
 * Cart me add par:         trackActivity(product.id, "add_to_cart")
 * Wishlist par:            trackActivity(product.id, "wishlist")
 * Search par:              trackActivity(null, "search", query)
 * Bid par:                 trackActivity(product.id, "bid")
 */
export async function trackActivity(
  productId: string | number | null,
  eventType: EventType,
  searchQuery: string | null = null
): Promise<void> {
  if (!productId && eventType !== "search") return;
  try {
    await fetch(`${API}/activity`, {
      method: "POST",
      headers: getAuthHeaders(),
      body: JSON.stringify({
        product_id: productId,
        event_type: eventType,
        search_query: searchQuery,
      }),
    });
  } catch (err) {
    console.error("trackActivity error:", err);
  }
}