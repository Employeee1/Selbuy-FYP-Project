const { BIDDING_ENABLED } = require("../config/features");
const supabase = require("../config/supabase");
const { correctSearch } = require("../services/searchCorrection");

/**
 * GET /api/products/suggest?q=iph
 * Lightweight type-ahead suggestions for the store search box.
 * Returns matching active products (best matches first) and matching categories.
 */
async function getSearchSuggestions(req, res) {
  try {
    const raw = String(req.query.q || "").trim().slice(0, 60);
    // characters that would break the PostgREST filter syntax or act as wildcards
    const typed = raw.replace(/[%_,()"'\\*]/g, " ").replace(/\s+/g, " ").trim();
    if (!typed) return res.json({ success: true, query: raw, products: [], categories: [] });
    // Misspelled words are corrected ("samsng" -> "samsung"); the box shows "Did you mean".
    const correction = await correctSearch(typed);
    const q = correction.changed ? correction.corrected : typed;

    let suggestQuery = supabase
      .from("products")
      .select("id, title, category, price, images, views, is_auction")
      .eq("status", "active")
      .gt("stock", 0)
      .or(`title.ilike."%${q}%",category.ilike."%${q}%"`)
      .order("views", { ascending: false })
      .limit(40);
    if (!BIDDING_ENABLED) suggestQuery = suggestQuery.not("is_auction", "is", true);
    const { data, error } = await suggestQuery;
    if (error) throw error;

    const needle = q.toLowerCase();
    const rank = (text) => {
      const t = String(text || "").toLowerCase();
      if (t.startsWith(needle)) return 0;                       // "iph" -> "iPhone 13"
      if (t.split(/[\s\-/]+/).some((w) => w.startsWith(needle))) return 1; // word starts with it
      if (t.includes(needle)) return 2;
      return 3;
    };

    const products = (data || [])
      .map((p) => ({ ...p, _rank: rank(p.title) }))
      .sort((a, b) => a._rank - b._rank || (b.views || 0) - (a.views || 0))
      .slice(0, 6)
      .map(({ _rank, views, ...p }) => ({
        ...p,
        image: Array.isArray(p.images) ? p.images[0] || null : null,
        images: undefined,
      }));

    const categoryCounts = new Map();
    for (const p of data || []) {
      if (p.category && rank(p.category) < 3) {
        categoryCounts.set(p.category, (categoryCounts.get(p.category) || 0) + 1);
      }
    }
    const categories = [...categoryCounts.entries()]
      .sort((a, b) => b[1] - a[1])
      .slice(0, 3)
      .map(([name, count]) => ({ name, count }));

    res.set("Cache-Control", "public, max-age=30");
    return res.json({
      success: true,
      query: raw,
      ...(correction.changed ? { corrected: q } : {}),
      products,
      categories,
    });
  } catch (error) {
    console.error("Search suggestions failed:", error.message);
    return res.status(500).json({ success: false, message: "Suggestions are unavailable" });
  }
}

module.exports = { getSearchSuggestions };
