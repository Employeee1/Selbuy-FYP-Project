const API_BASE =
  import.meta.env.VITE_API_BASE_URL || "http://localhost:5000/api";

const GUEST_ID_KEY = "selbuy_guest_id";

function getGuestId(): string {
  const saved = localStorage.getItem(GUEST_ID_KEY);
  if (saved && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(saved)) {
    return saved;
  }
  const id = globalThis.crypto?.randomUUID?.();
  if (id) localStorage.setItem(GUEST_ID_KEY, id);
  return id || "";
}

function getUserHeaders(): Record<string, string> {
  const userId =
    localStorage.getItem("userId") ||
    (() => {
      try {
        const u = JSON.parse(localStorage.getItem("user") || "{}");
        return u?.id || u?._id || "";
      } catch {
        return "";
      }
    })();

  const token = localStorage.getItem("token");
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
  };
  if (userId) headers["x-user-id"] = String(userId);
  if (token) headers["Authorization"] = `Bearer ${token}`;
  headers["x-guest-id"] = getGuestId();
  return headers;
}

/* ============ ACTIVITY LOGGERS ============ */

export async function logSearch(query: string, category?: string) {
  if (!query?.trim()) return;
  try {
    await fetch(`${API_BASE}/activities`, {
      method: "POST",
      credentials: "include",
      headers: getUserHeaders(),
      body: JSON.stringify({
        type: "search",
        query: query.trim(),
        category,
        eventId: globalThis.crypto?.randomUUID?.(),
      }),
    });
  } catch (error) {
    console.warn("Search activity could not be recorded:", error);
  }
}

export async function logClick(productId: string, category?: string) {
  if (!productId) return;
  try {
    await fetch(`${API_BASE}/activities`, {
      method: "POST",
      credentials: "include",
      headers: getUserHeaders(),
      body: JSON.stringify({
        type: "click",
        productId,
        category,
        eventId: globalThis.crypto?.randomUUID?.(),
      }),
    });
  } catch (error) {
    console.warn("Product click activity could not be recorded:", error);
  }
}

/* ============ CART ============ */
export async function addToCartAPI(productId: string, qty = 1) {
  try {
    const res = await fetch(`${API_BASE}/cart`, {
      method: "POST",
      credentials: "include",
      headers: getUserHeaders(),
      body: JSON.stringify({ productId, qty }),
    });
    return await res.json();
  } catch (err: any) {
    return { success: false, message: err.message };
  }
}

export async function fetchCartAPI() {
  try {
    const res = await fetch(`${API_BASE}/cart`, {
      credentials: "include",
      headers: getUserHeaders(),
    });
    const json = await res.json();
    return json.data || json.items || [];
  } catch {
    return [];
  }
}

/* ============ WISHLIST ============ */
export async function addToWishlistAPI(productId: string) {
  try {
    const res = await fetch(`${API_BASE}/wishlist`, {
      method: "POST",
      credentials: "include",
      headers: getUserHeaders(),
      body: JSON.stringify({ productId }),
    });
    return await res.json();
  } catch (err: any) {
    return { success: false, message: err.message };
  }
}

export async function fetchWishlistAPI() {
  try {
    const res = await fetch(`${API_BASE}/wishlist`, {
      credentials: "include",
      headers: getUserHeaders(),
    });
    const json = await res.json();
    return json.data || json.items || [];
  } catch {
    return [];
  }
}

/* ============ ORDER / BUY ============ */
export async function createOrderAPI(
  items: { productId: string; qty: number }[],
  shipping: { name?: string; address?: string; city?: string },
  payment_method = "cod"
) {
  try {
    const res = await fetch(`${API_BASE}/orders`, {
      method: "POST",
      credentials: "include",
      headers: getUserHeaders(),
      body: JSON.stringify({ items, shipping, payment_method }),
    });
    return await res.json();
  } catch (err: any) {
    return { success: false, message: err.message };
  }
}

export function isLoggedIn(): boolean {
  return !!localStorage.getItem("token") || !!localStorage.getItem("user");
}