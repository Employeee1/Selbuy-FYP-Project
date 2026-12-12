import { useCallback, useEffect, useMemo, useState } from "react";
import { Link } from "react-router";
import { AnimatePresence, motion } from "framer-motion";
import { LayoutGrid, List, Rows3, ShoppingCart, Sparkles, Trash2 } from "lucide-react";
import { API_BASE } from "../lib/api";
import { connectRealtime } from "../lib/realtime";
import { trackRecommendationSignal } from "../lib/recommendationSignals";
import { useCart } from "../context/CartContext";
import RecommendationShelf from "../components/ecommerce/RecommendationShelf";
import { LOADING_IMG } from "../lib/loadingImage";

/* ============================================================
   BUYER WISHLIST
   Three views: grid, table (default) and compact rows. Bulk actions.
   ============================================================ */

const FALLBACK = LOADING_IMG;

type WishProduct = {
  id: string;
  title?: string;
  price?: number | string;
  images?: string[];
  category?: string;
  location?: string;
  status?: string;
  stock?: number | null;
  is_auction?: boolean;
};
type WishItem = { id: string; title: string; price: number; images: string[]; product: WishProduct | null; order: number };
type View = "grid" | "table" | "compact";

function formatPrice(n: number) {
  return `Rs. ${Number(n || 0).toLocaleString("en-PK")}`;
}

function availability(item: WishItem): { ok: boolean; label?: string } {
  const p = item.product;
  if (!p) return { ok: false, label: "No longer listed" };
  if (p.status && p.status !== "active") return { ok: false, label: "Unavailable" };
  if (p.stock !== null && p.stock !== undefined && Number(p.stock) < 1) return { ok: false, label: "Sold out" };
  return { ok: true };
}

export default function BuyerWishlist() {
  const [items, setItems] = useState<WishItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [view, setView] = useState<View>(() => (localStorage.getItem("selbuy_wishlist_view") as View) || "table");
  const [selected, setSelected] = useState<string[]>([]);
  const [busy, setBusy] = useState<string | null>(null);
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");

  const token = localStorage.getItem("token") || "";
  const { addToCart } = useCart();

  const flash = (kind: "ok" | "err", text: string) => {
    if (kind === "ok") { setNotice(text); setError(""); } else { setError(text); setNotice(""); }
    window.setTimeout(() => (kind === "ok" ? setNotice("") : setError("")), 3000);
  };

  const load = useCallback(async (silent = false) => {
    if (!token) { setLoading(false); return; }
    if (!silent) setLoading(true);
    try {
      const res = await fetch(`${API_BASE}/wishlist`, { headers: { Authorization: `Bearer ${token}` } });
      const json = await res.json();
      const rows: any[] = json?.success ? json.data || json.items || [] : [];
      setItems(rows.map((r, i) => ({
        id: String(r.id || r.product_id),
        title: r.title || r.product?.title || "",
        price: Number(r.price ?? r.product?.price ?? 0),
        images: r.images || r.product?.images || [],
        product: r.product || null,
        order: i, // API returns most recently saved first
      })));
    } catch {
      if (!silent) setItems([]);
    } finally {
      if (!silent) setLoading(false);
    }
  }, [token]);

  useEffect(() => {
    void load();
    const disconnect = connectRealtime((event) => {
      if (event.type === "user_activities" || event.type === "products") void load(true);
    });
    return () => disconnect();
  }, [load]);

  useEffect(() => { localStorage.setItem("selbuy_wishlist_view", view); }, [view]);

  const filtered = useMemo(() => [...items].sort((a, b) => a.order - b.order), [items]);

  const removeOne = async (id: string, quiet = false) => {
    const res = await fetch(`${API_BASE}/wishlist/${encodeURIComponent(id)}`, {
      method: "DELETE",
      headers: { Authorization: `Bearer ${token}` },
    });
    const json = await res.json().catch(() => ({}));
    if (!res.ok || !json.success) throw new Error(json.message || "Unable to remove item from wishlist");
    void trackRecommendationSignal("wishlist_remove", id);
    setItems((prev) => prev.filter((i) => i.id !== id));
    setSelected((prev) => prev.filter((x) => x !== id));
    if (!quiet) flash("ok", "Removed from your wishlist.");
  };

  const remove = async (id: string) => {
    setBusy(id);
    try { await removeOne(id); } catch (e) { flash("err", e instanceof Error ? e.message : "Unable to remove item"); }
    finally { setBusy(null); }
  };

  const moveToCart = async (id: string, quiet = false) => {
    const result = await addToCart({ id });
    if (!result.ok) throw new Error(result.message || "Unable to add item to cart");
    await removeOne(id, true);
    if (!quiet) flash("ok", "Moved to your cart.");
  };

  const addOne = async (id: string) => {
    setBusy(id);
    try { await moveToCart(id); } catch (e) { flash("err", e instanceof Error ? e.message : "Unable to add to cart"); }
    finally { setBusy(null); }
  };

  const bulk = async (action: "cart" | "remove") => {
    setBusy("bulk");
    let done = 0;
    try {
      for (const id of selected) {
        const item = items.find((i) => i.id === id);
        if (action === "cart") {
          if (!item || !availability(item).ok || item.product?.is_auction) continue;
          await moveToCart(id, true);
        } else {
          await removeOne(id, true);
        }
        done += 1;
      }
      flash("ok", action === "cart" ? `${done} item(s) moved to your cart.` : `${done} item(s) removed.`);
    } catch (e) {
      flash("err", e instanceof Error ? e.message : "Something went wrong");
    } finally {
      setBusy(null);
      setSelected([]);
    }
  };

  const toggle = (id: string) => setSelected((p) => (p.includes(id) ? p.filter((x) => x !== id) : [...p, id]));
  const allVisibleSelected = filtered.length > 0 && filtered.every((i) => selected.includes(i.id));
  const toggleAll = () =>
    setSelected(allVisibleSelected ? selected.filter((id) => !filtered.some((i) => i.id === id)) : [...new Set([...selected, ...filtered.map((i) => i.id)])]);

  /* ---------- row actions (shared by all views) ---------- */
  const Actions = ({ item, compact = false }: { item: WishItem; compact?: boolean }) => {
    const av = availability(item);
    return (
      <div className="flex items-center justify-end gap-2">
        {item.product?.is_auction ? (
          <Link to={`/product/${item.id}`} className={`inline-flex items-center justify-center rounded-xl border border-indigo-200 dark:border-indigo-500/30 px-4 font-semibold text-indigo-600 dark:text-indigo-400 transition hover:bg-indigo-50 dark:hover:bg-indigo-500/10 ${compact ? "h-9 text-xs" : "h-10 text-sm"}`}>
            View auction
          </Link>
        ) : (
          <button
            type="button"
            disabled={!av.ok || busy === item.id || busy === "bulk"}
            onClick={() => void addOne(item.id)}
            className={`inline-flex items-center justify-center gap-1.5 rounded-xl bg-indigo-600 px-4 font-semibold text-white shadow-md shadow-indigo-200 dark:shadow-none transition hover:bg-indigo-700 disabled:cursor-not-allowed disabled:bg-slate-300 disabled:shadow-none ${compact ? "h-9 text-xs" : "h-10 text-sm"}`}
          >
            {av.ok ? "Add to cart" : av.label}
          </button>
        )}
        <button
          type="button"
          aria-label="Remove from wishlist"
          disabled={busy === item.id || busy === "bulk"}
          onClick={() => void remove(item.id)}
          className={`inline-flex items-center justify-center rounded-xl border border-rose-200 dark:border-rose-500/30 text-rose-500 transition hover:bg-rose-50 dark:hover:bg-rose-500/10 disabled:opacity-50 ${compact ? "h-9 w-9" : "h-10 w-10"}`}
        >
          <Trash2 size={16} />
        </button>
      </div>
    );
  };

  const Thumb = ({ item, size = "h-14 w-14" }: { item: WishItem; size?: string }) => (
    <Link to={`/product/${item.id}`} className={`${size} flex-shrink-0 overflow-hidden rounded-xl bg-slate-100 dark:bg-gray-800`}>
      <img
        src={item.images?.[0] || FALLBACK}
        alt=""
        className="h-full w-full object-cover"
        onError={(e) => { (e.target as HTMLImageElement).src = FALLBACK; }}
      />
    </Link>
  );

  if (loading) {
    return (
      <div className="flex min-h-[60vh] items-center justify-center">
        <div className="h-12 w-12 animate-spin rounded-full border-2 border-transparent border-r-cyan-400 border-t-indigo-500" />
      </div>
    );
  }

  return (
    <div className="space-y-6 text-slate-800 dark:text-gray-100">
      {/* Alerts */}
      <AnimatePresence>
        {(notice || error) && (
          <motion.p
            initial={{ opacity: 0, y: -8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -8 }}
            role={error ? "alert" : "status"}
            className={`rounded-2xl border px-4 py-3 text-sm shadow-sm ${error ? "border-rose-200 dark:border-rose-500/30 bg-rose-50 dark:bg-rose-500/10 text-rose-700 dark:text-rose-300" : "border-emerald-200 dark:border-emerald-500/30 bg-emerald-50 dark:bg-emerald-500/10 text-emerald-700 dark:text-emerald-300"}`}
          >
            {error || notice}
          </motion.p>
        )}
      </AnimatePresence>

      {/* Header */}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <span className="mb-3 inline-flex items-center gap-1.5 rounded-full border border-indigo-200 dark:border-indigo-500/30 bg-indigo-50 dark:bg-indigo-500/10 px-3 py-1 text-[10px] font-semibold uppercase tracking-widest text-indigo-600 dark:text-indigo-400">
            <Sparkles size={12} /> Curated collection
          </span>
          <h1 className="text-3xl font-bold tracking-tight text-slate-900 dark:text-white sm:text-4xl">My Wishlist</h1>
          <p className="mt-1 text-sm text-slate-500 dark:text-gray-400">
            <span className="font-semibold text-indigo-600 dark:text-indigo-400">{items.length}</span> saved items · organized your way
          </p>
        </div>
        <div className="flex items-center gap-1 rounded-2xl border border-slate-200 dark:border-gray-700 bg-white dark:bg-gray-900 p-1.5 shadow-sm" role="tablist" aria-label="Choose view">
          {([
            ["grid", LayoutGrid, "Grid view"],
            ["table", List, "Table view"],
            ["compact", Rows3, "Compact view"],
          ] as const).map(([key, Icon, label]) => (
            <button
              key={key}
              type="button"
              role="tab"
              aria-selected={view === key}
              aria-label={label}
              title={label}
              onClick={() => setView(key)}
              className={`grid h-10 w-10 place-items-center rounded-xl transition ${view === key ? "bg-indigo-600 text-white shadow-md shadow-indigo-200 dark:shadow-none" : "text-slate-500 dark:text-gray-400 hover:bg-slate-100 dark:hover:bg-gray-800"}`}
            >
              <Icon size={18} />
            </button>
          ))}
        </div>
      </div>

      {/* Bulk actions */}
      {selected.length > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-indigo-200 dark:border-indigo-500/30 bg-indigo-50 dark:bg-indigo-500/10 px-4 py-3 text-sm">
          <span className="font-semibold text-indigo-700 dark:text-indigo-300">{selected.length} selected</span>
          <div className="flex gap-2">
            <button type="button" disabled={busy === "bulk"} onClick={() => void bulk("cart")} className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-4 py-2 font-semibold text-white hover:bg-indigo-700 disabled:opacity-60">
              <ShoppingCart size={15} /> Move to cart
            </button>
            <button type="button" disabled={busy === "bulk"} onClick={() => void bulk("remove")} className="inline-flex items-center gap-1.5 rounded-xl border border-rose-200 dark:border-rose-500/30 bg-white dark:bg-gray-900 px-4 py-2 font-semibold text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-500/10 disabled:opacity-60">
              <Trash2 size={15} /> Remove
            </button>
            <button type="button" onClick={() => setSelected([])} className="rounded-xl px-3 py-2 font-semibold text-slate-500 dark:text-gray-400 hover:bg-white dark:hover:bg-gray-800">Clear</button>
          </div>
        </div>
      )}

      {/* Content */}
      {items.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-slate-300 dark:border-gray-600 bg-white dark:bg-gray-900 px-6 py-16 text-center">
          <h2 className="text-lg font-bold text-slate-900 dark:text-white">Your wishlist is empty</h2>
          <p className="mt-1 text-sm text-slate-500 dark:text-gray-400">Tap the ♥ on any product to save it here.</p>
          <Link to="/welcome" className="mt-5 inline-flex rounded-xl bg-indigo-600 px-5 py-3 text-sm font-semibold text-white">Browse the store</Link>
        </div>
      ) : view === "table" ? (
        <div className="overflow-x-auto rounded-2xl border border-slate-200 dark:border-gray-700 bg-white dark:bg-gray-900 shadow-sm">
          <table className="w-full min-w-[760px] text-left">
            <thead className="bg-slate-50 dark:bg-gray-800 text-xs font-semibold uppercase tracking-wider text-slate-600 dark:text-gray-300">
              <tr>
                <th className="w-12 px-5 py-4">
                  <input type="checkbox" aria-label="Select all" checked={allVisibleSelected} onChange={toggleAll} className="h-4 w-4 accent-indigo-600" />
                </th>
                <th className="px-3 py-4">Product</th>
                <th className="px-3 py-4">Category</th>
                <th className="px-3 py-4">Location</th>
                <th className="px-3 py-4">Price</th>
                <th className="px-5 py-4 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-gray-800">
              {filtered.map((item) => (
                <tr key={item.id} className={`transition hover:bg-slate-50/70 ${selected.includes(item.id) ? "bg-indigo-50/40 dark:bg-indigo-500/10" : ""}`}>
                  <td className="px-5 py-4">
                    <input type="checkbox" aria-label={`Select ${item.title}`} checked={selected.includes(item.id)} onChange={() => toggle(item.id)} className="h-4 w-4 accent-indigo-600" />
                  </td>
                  <td className="px-3 py-4">
                    <div className="flex items-center gap-3">
                      <Thumb item={item} />
                      <Link to={`/product/${item.id}`} className="font-semibold text-slate-900 dark:text-white hover:text-indigo-600">{item.title || "Product"}</Link>
                    </div>
                  </td>
                  <td className="px-3 py-4 text-sm text-slate-600 dark:text-gray-300">{item.product?.category || "—"}</td>
                  <td className="px-3 py-4 text-sm text-slate-600 dark:text-gray-300">{item.product?.location || "—"}</td>
                  <td className="px-3 py-4 text-base font-bold text-indigo-600 dark:text-indigo-400">{formatPrice(item.price)}</td>
                  <td className="px-5 py-4"><Actions item={item} /></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : view === "grid" ? (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
          {filtered.map((item) => (
            <div key={item.id} className={`flex flex-col overflow-hidden rounded-2xl border bg-white dark:bg-gray-900 shadow-sm transition hover:-translate-y-0.5 hover:shadow-md ${selected.includes(item.id) ? "border-indigo-300 ring-2 ring-indigo-100 dark:ring-indigo-500/20" : "border-slate-200 dark:border-gray-700"}`}>
              <div className="relative">
                <Thumb item={item} size="block h-48 w-full rounded-none" />
                <input type="checkbox" aria-label={`Select ${item.title}`} checked={selected.includes(item.id)} onChange={() => toggle(item.id)} className="absolute left-3 top-3 h-4 w-4 accent-indigo-600" />
              </div>
              <div className="flex flex-1 flex-col gap-2 p-4">
                <Link to={`/product/${item.id}`} className="line-clamp-1 font-semibold text-slate-900 dark:text-white hover:text-indigo-600">{item.title || "Product"}</Link>
                <p className="truncate text-xs text-slate-500 dark:text-gray-400">{[item.product?.category, item.product?.location].filter(Boolean).join(" · ") || "—"}</p>
                <p className="text-lg font-bold text-indigo-600 dark:text-indigo-400">{formatPrice(item.price)}</p>
                <div className="mt-auto pt-1"><Actions item={item} /></div>
              </div>
            </div>
          ))}
        </div>
      ) : (
        <div className="divide-y divide-slate-100 dark:divide-gray-800 rounded-2xl border border-slate-200 dark:border-gray-700 bg-white dark:bg-gray-900 shadow-sm">
          {filtered.map((item) => (
            <div key={item.id} className={`flex items-center gap-3 px-4 py-2.5 ${selected.includes(item.id) ? "bg-indigo-50/40 dark:bg-indigo-500/10" : ""}`}>
              <input type="checkbox" aria-label={`Select ${item.title}`} checked={selected.includes(item.id)} onChange={() => toggle(item.id)} className="h-4 w-4 accent-indigo-600" />
              <Thumb item={item} size="h-10 w-10" />
              <div className="min-w-0 flex-1">
                <Link to={`/product/${item.id}`} className="block truncate text-sm font-semibold text-slate-900 dark:text-white hover:text-indigo-600">{item.title || "Product"}</Link>
                <span className="text-xs text-slate-500 dark:text-gray-400">{[item.product?.category, item.product?.location].filter(Boolean).join(" · ")}</span>
              </div>
              <span className="whitespace-nowrap text-sm font-bold text-indigo-600 dark:text-indigo-400">{formatPrice(item.price)}</span>
              <Actions item={item} compact />
            </div>
          ))}
        </div>
      )}

      {/* AI recommendations based on what was saved */}
      <RecommendationShelf title="You may also like" limit={4} />
    </div>
  );
}
