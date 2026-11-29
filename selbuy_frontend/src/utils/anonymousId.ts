import { API_BASE } from "../lib/api";
import { getRecommendationHeaders } from "../lib/recommendationSignals";

/** Guest ID - browser localStorage me store */
export function getAnonymousId(): string {
  return getRecommendationHeaders()["x-anonymous-id"];
}

/** Attach a verified JWT for buyers or the persistent anonymous session for guests. */
export function getAuthHeaders(): Record<string, string> {
  return {
    "Content-Type": "application/json",
    ...getRecommendationHeaders(),
  };
}

/**
 * Login/signin SUCCESS ke baad call karo (user object localStorage me save hone ke BAAD):
 * guest ki history buyer ke account se jud jaati hai.
 */
export async function mergeAnonymousHistory(): Promise<boolean> {
  if (!localStorage.getItem("selbuy_guest_id")) return true;
  const anonymousId = getAnonymousId();
  try {
    const response = await fetch(`${API_BASE}/recommendations/merge`, {
      method: "POST",
      credentials: "include",
      headers: { ...getAuthHeaders(), "x-anonymous-id": anonymousId },
    });
    if (!response.ok) {
      throw new Error(`Guest history merge failed (${response.status})`);
    }
    return true;
  } catch (err) {
    console.error("mergeAnonymousHistory error:", err);
    return false;
  }
}