import { API_BASE } from "./api";

const ANONYMOUS_ID_KEY = "selbuy_guest_id";

function anonymousId() {
  let id = localStorage.getItem(ANONYMOUS_ID_KEY);
  if (!id || !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)) {
    id = globalThis.crypto?.randomUUID?.();
    if (!id) {
      const bytes = new Uint8Array(16);
      globalThis.crypto.getRandomValues(bytes);
      bytes[6] = (bytes[6] & 0x0f) | 0x40;
      bytes[8] = (bytes[8] & 0x3f) | 0x80;
      id = [...bytes].map((byte) => byte.toString(16).padStart(2, "0")).join("");
      id = `${id.slice(0, 8)}-${id.slice(8, 12)}-${id.slice(12, 16)}-${id.slice(16, 20)}-${id.slice(20)}`;
    }
    localStorage.setItem(ANONYMOUS_ID_KEY, id);
  }
  return id;
}

export function getRecommendationHeaders(): Record<string, string> {
  const headers: Record<string, string> = {
    Accept: "application/json",
    "x-anonymous-id": anonymousId(),
  };

  let token = localStorage.getItem("token");
  if (!token) {
    try {
      const user = JSON.parse(localStorage.getItem("user") || "null");
      token = user?.token || null;
    } catch {
      token = null;
    }
  }

  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }

  return headers;
}

export async function trackRecommendationSignal(
  eventType:
    | "view"
    | "click"
    | "search"
    | "add_to_cart"
    | "remove_from_cart"
    | "purchase"
    | "wishlist"
    | "wishlist_remove"
    | "compare"
    | "compare_remove",
  productId?: string,
  searchQuery?: string
) {
  try {
    const response = await fetch(`${API_BASE}/recommendations/activity`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        ...getRecommendationHeaders(),
      },
      credentials: "include",
      body: JSON.stringify({
        event_id: globalThis.crypto?.randomUUID?.(),
        event_type: eventType,
        ...(productId ? { product_id: productId } : {}),
        ...(searchQuery ? { search_query: searchQuery } : {}),
      }),
    });

    if (!response.ok) {
      const result = await response.json().catch(() => ({}));
      console.warn(
        "Recommendation signal was not recorded:",
        result.message || response.statusText
      );
      return;
    }

    window.dispatchEvent(new Event("selbuy:recommendation-signal"));
  } catch (error) {
    console.warn("Recommendation signal was not recorded:", error);
  }
}
