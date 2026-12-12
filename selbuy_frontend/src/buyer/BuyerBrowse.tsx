import { BIDDING_ENABLED } from "../lib/features";
import { displayCondition } from "../lib/condition";
import type { ReactElement } from "react";
import { CATEGORY_NAMES } from "../lib/categories";
import { useEffect, useState, useCallback } from "react";
import { Link } from "react-router";
import { motion, AnimatePresence } from "framer-motion";
import { API_BASE } from "../lib/api";
import { getRecommendationHeaders, trackRecommendationSignal } from "../lib/recommendationSignals";
import { useCart } from "../context/CartContext";
import RecommendationShelf from "../components/ecommerce/RecommendationShelf";

/* ============================================================
   BUYER BROWSE — 2040 Ultra-Advanced Marketplace (Light)
   5 Layouts · Neural Filters · AI Quick View · Clean Design
   ============================================================ */

const FALLBACK = "https://via.placeholder.com/300?text=No+Image";

/* -------------------- Icons -------------------- */
const IconSearch = ({ className = "" }: { className?: string }) => (
  <svg className={className} width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
    <circle cx="11" cy="11" r="8" />
    <line x1="21" y1="21" x2="16.65" y2="16.65" />
  </svg>
);
const IconFilter = ({ className = "" }: { className?: string }) => (
  <svg className={className} width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
    <polygon points="22 3 2 3 10 12.46 10 19 14 21 14 12.46 22 3" />
  </svg>
);
const IconGrid = ({ className = "" }: { className?: string }) => (
  <svg className={className} width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
    <rect x="3" y="3" width="7" height="7" rx="1.5" />
    <rect x="14" y="3" width="7" height="7" rx="1.5" />
    <rect x="3" y="14" width="7" height="7" rx="1.5" />
    <rect x="14" y="14" width="7" height="7" rx="1.5" />
  </svg>
);
const IconList = ({ className = "" }: { className?: string }) => (
  <svg className={className} width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
    <line x1="8" y1="6" x2="21" y2="6" />
    <line x1="8" y1="12" x2="21" y2="12" />
    <line x1="8" y1="18" x2="21" y2="18" />
    <line x1="3" y1="6" x2="3.01" y2="6" />
    <line x1="3" y1="12" x2="3.01" y2="12" />
    <line x1="3" y1="18" x2="3.01" y2="18" />
  </svg>
);
const IconLayers = ({ className = "" }: { className?: string }) => (
  <svg className={className} width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
    <polygon points="12 2 2 7 12 12 22 7 12 2" />
    <polyline points="2 17 12 22 22 17" />
    <polyline points="2 12 12 17 22 12" />
  </svg>
);
const IconCompact = ({ className = "" }: { className?: string }) => (
  <svg className={className} width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
    <rect x="3" y="3" width="5" height="5" rx="1" />
    <rect x="10" y="3" width="5" height="5" rx="1" />
    <rect x="17" y="3" width="4" height="5" rx="1" />
    <rect x="3" y="10" width="5" height="5" rx="1" />
    <rect x="10" y="10" width="5" height="5" rx="1" />
    <rect x="17" y="10" width="4" height="5" rx="1" />
    <rect x="3" y="17" width="5" height="4" rx="1" />
    <rect x="10" y="17" width="5" height="4" rx="1" />
    <rect x="17" y="17" width="4" height="4" rx="1" />
  </svg>
);
const IconExpand = ({ className = "" }: { className?: string }) => (
  <svg className={className} width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
    <polyline points="15 3 21 3 21 9" />
    <polyline points="9 21 3 21 3 15" />
    <line x1="21" y1="3" x2="14" y2="10" />
    <line x1="3" y1="21" x2="10" y2="14" />
  </svg>
);
const IconHeart = ({ className = "" }: { className?: string }) => (
  <svg className={className} width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
    <path d="M20.84 4.61a5.5 5.5 0 00-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 00-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 000-7.78z" />
  </svg>
);
const IconCart = ({ className = "" }: { className?: string }) => (
  <svg className={className} width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
    <circle cx="9" cy="21" r="1" />
    <circle cx="20" cy="21" r="1" />
    <path d="M1 1h4l2.68 13.39a2 2 0 002 1.61h9.72a2 2 0 002-1.61L23 6H6" />
  </svg>
);
const IconEye = ({ className = "" }: { className?: string }) => (
  <svg className={className} width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
    <path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z" />
    <circle cx="12" cy="12" r="3" />
  </svg>
);
const IconMapPin = ({ className = "" }: { className?: string }) => (
  <svg className={className} width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
    <path d="M21 10c0 7-9 13-9 13s-9-6-9-13a9 9 0 0118 0z" />
    <circle cx="12" cy="10" r="3" />
  </svg>
);
const IconX = ({ className = "" }: { className?: string }) => (
  <svg className={className} width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
    <line x1="18" y1="6" x2="6" y2="18" />
    <line x1="6" y1="6" x2="18" y2="18" />
  </svg>
);
const IconSparkles = ({ className = "" }: { className?: string }) => (
  <svg className={className} width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
    <path d="M12 3l1.9 5.7L19.6 10l-5.7 1.9L12 17.6l-1.9-5.7L4.4 10l5.7-1.9L12 3z" />
    <path d="M19 15l.9 2.6L22.5 18l-2.6.9L19 21.5l-.9-2.6L15.5 18l2.6-.9L19 15z" />
  </svg>
);
const IconZap = ({ className = "" }: { className?: string }) => (
  <svg className={className} width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
    <polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2" />
  </svg>
);
const IconTrending = ({ className = "" }: { className?: string }) => (
  <svg className={className} width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
    <polyline points="23 6 13.5 15.5 8.5 10.5 1 18" />
    <polyline points="17 6 23 6 23 12" />
  </svg>
);

type Layout = "masonry" | "grid" | "list" | "compact" | "immersive";

const LAYOUTS: { id: Layout; icon: (p: any) => ReactElement; label: string }[] = [
  { id: "masonry", icon: IconLayers, label: "Masonry" },
  { id: "grid", icon: IconGrid, label: "Grid" },
  { id: "list", icon: IconList, label: "List" },
  { id: "compact", icon: IconCompact, label: "Compact" },
  { id: "immersive", icon: IconExpand, label: "Immersive" },
];

function formatPrice(n: number) {
  return `Rs. ${Number(n || 0).toLocaleString("en-PK")}`;
}

/* ============================================================
   MAIN
   ============================================================ */
export default function BuyerBrowse() {
  const { addToCart } = useCart();
  const [products, setProducts] = useState<any[]>([]);
  const [categories, setCategories] = useState<string[]>([]);
  const [loading, setLoading] = useState(true);
  const [layout, setLayout] = useState<Layout>(
    () => (localStorage.getItem("browse-layout") as Layout) || "masonry"
  );
  const [search, setSearch] = useState("");
  // Typo correction from the server ("ipone" -> "iphone"); exactSearch = "search instead for" the typed words
  const [searchCorrection, setSearchCorrection] = useState<{ original: string; corrected: string } | null>(null);
  const [exactSearch, setExactSearch] = useState(false);
  const [category, setCategory] = useState("");
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [priceMin, setPriceMin] = useState(0);
  const [priceMax, setPriceMax] = useState(0); // 0 = no upper limit
  const [condition, setCondition] = useState("");
  const [sellerType, setSellerType] = useState("");
  const [location, setLocation] = useState("");
  const [sellingMethod, setSellingMethod] = useState("");
  const [sort, setSort] = useState("newest");
  const [page, setPage] = useState(1);
  const [total, setTotal] = useState(0);
  const [compare, setCompare] = useState<any[]>([]);
  const [quickView, setQuickView] = useState<any>(null);
  const [compareOpen, setCompareOpen] = useState(false);
  const [actionMessage, setActionMessage] = useState("");
  const [searchFocused, setSearchFocused] = useState(false);

  useEffect(() => {
    localStorage.setItem("browse-layout", layout);
  }, [layout]);

  useEffect(() => {
    let cancelled = false;
    fetch(`${API_BASE}/products/categories`)
      .then((response) => response.json())
      .then((json) => {
        if (!cancelled && json.success && Array.isArray(json.data)) {
          setCategories(json.data.map((item: any) => String(item.name)).filter(Boolean));
        }
      })
      .catch(() => undefined);
    return () => { cancelled = true; };
  }, []);

  useEffect(() => {
    setLoading(true);
    let cancelled = false;
    const controller = new AbortController();
    const timeoutId = window.setTimeout(() => {
      const params = new URLSearchParams();
      params.set("limit", "40");
      params.set("page", String(page));
      params.set("sort", sort);
      if (search.trim()) params.set("search", search.trim());
      if (search.trim() && exactSearch) params.set("exact", "1");
      if (category) params.set("category", category);
      if (condition) params.set("condition", condition);
      if (sellerType) params.set("seller_type", sellerType);
      if (location.trim()) params.set("location", location.trim());
      if (sellingMethod) params.set("is_auction", sellingMethod === "auction" ? "true" : "false");
      if (priceMin > 0) params.set("min_price", String(priceMin));
      if (priceMax > 0) params.set("max_price", String(priceMax));
      fetch(`${API_BASE}/products?${params}`, { signal: controller.signal })
        .then((res) => {
          if (!res.ok) throw new Error("Unable to load listings");
          return res.json();
        })
        .then((json) => {
          if (cancelled) return;
          if (json.success) {
            setProducts(json.data || json.products || []);
            setTotal(Number(json.total ?? json.count ?? 0));
            setSearchCorrection(json.searchCorrection || null);
          } else {
            setProducts([]);
            setTotal(0);
          }
        })
        .catch(() => {
          if (cancelled) return;
          setProducts([]);
          setTotal(0);
        })
        .finally(() => { if (!cancelled) setLoading(false); });
    }, 250);
    return () => {
      cancelled = true;
      controller.abort();
      window.clearTimeout(timeoutId);
    };
  }, [search, exactSearch, category, condition, sellerType, location, sellingMethod, priceMin, priceMax, sort, page]);

  useEffect(() => {
    const query = search.trim();
    if (query.length < 2) return;
    const timer = window.setTimeout(() => {
      void trackRecommendationSignal("search", undefined, query);
    }, 500);
    return () => window.clearTimeout(timer);
  }, [search]);

  const filtered = products;

  const toggleCompare = useCallback((p: any) => {
    const removing = compare.some((item) => item.id === p.id);
    void trackRecommendationSignal(removing ? "compare_remove" : "compare", String(p.id));
    setCompare((prev) =>
      prev.find((c) => c.id === p.id)
        ? prev.filter((c) => c.id !== p.id)
        : prev.length < 4
        ? [...prev, p]
        : prev
    );
  }, [compare]);

  const addWishlist = useCallback(async (product: any) => {
    try {
      const response = await fetch(`${API_BASE}/wishlist`, {
        method: "POST",
        credentials: "include",
        headers: {
          ...getRecommendationHeaders(),
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ productId: product.id }),
      });
      const result = await response.json();
      if (!response.ok || !result.success) {
        throw new Error(result.message || "Unable to add to wishlist");
      }
      void trackRecommendationSignal("wishlist", String(product.id));
      setActionMessage("Added to wishlist");
    } catch (error) {
      setActionMessage(error instanceof Error ? error.message : "Unable to add to wishlist");
    }
  }, []);

  const addCartItem = useCallback(async (product: any) => {
    const result = await addToCart({ id: String(product.id) });
    setActionMessage(result.ok ? "Added to cart" : result.message || "Unable to add to cart");
  }, [addToCart]);

  return (
    <div className="min-h-screen bg-white dark:bg-gradient-to-br dark:from-gray-950 dark:via-gray-950 dark:to-gray-900 text-slate-800 dark:text-gray-100">
      {/* Soft ambient background */}
      <div className="pointer-events-none fixed inset-0 overflow-hidden">
        <div className="absolute hidden dark:block -left-32 -top-32 h-[500px] w-[500px] rounded-full bg-indigo-200/20 blur-[140px]" />
        <div className="absolute hidden dark:block -right-32 top-1/4 h-[500px] w-[500px] rounded-full bg-cyan-200/15 blur-[140px]" />
        <div className="absolute hidden dark:block bottom-0 left-1/3 h-[400px] w-[600px] rounded-full bg-emerald-200/10 blur-[120px]" />
      </div>

      <div className="relative mx-auto max-w-7xl space-y-6 px-4 py-8 sm:px-6 lg:px-8">
        {/* Alert */}
        <AnimatePresence>
          {actionMessage && (
            <motion.p
              initial={{ opacity: 0, y: -10 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -10 }}
              role="status"
              className="flex items-center gap-3 rounded-2xl border border-indigo-200 dark:border-indigo-500/30 bg-indigo-50/80 dark:bg-indigo-500/10 px-4 py-3 text-sm text-indigo-700 dark:text-indigo-300 shadow-sm backdrop-blur-xl"
            >
              <span className="flex h-6 w-6 items-center justify-center rounded-full bg-indigo-100 dark:bg-indigo-500/20 text-indigo-600 dark:text-indigo-400">✓</span>
              {actionMessage}
            </motion.p>
          )}
        </AnimatePresence>

        <RecommendationShelf title="Picked for your activity" limit={6} />

        {/* Header */}
        <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <div className="mb-2 flex items-center gap-2">
              <span className="inline-flex items-center gap-1.5 rounded-full border border-indigo-200 dark:border-indigo-500/30 bg-indigo-50 dark:bg-indigo-500/10 px-3 py-1 text-[10px] font-semibold uppercase tracking-widest text-indigo-600 dark:text-indigo-400">
                <IconSparkles /> Smart Marketplace
              </span>
            </div>
            <h1 className="text-3xl font-bold tracking-tight text-slate-900 dark:text-white sm:text-4xl">
              Browse Marketplace
            </h1>
            <p className="mt-1 text-sm text-slate-500 dark:text-gray-400">
              Discover <span className="font-semibold text-indigo-600 dark:text-indigo-400">{total.toLocaleString()}</span> listings · curated for you
            </p>
            {searchCorrection && search.trim() && (
              <p className="mt-1 text-sm text-slate-600 dark:text-gray-300">
                Showing results for <strong className="text-slate-900 dark:text-white">{searchCorrection.corrected}</strong>.{" "}
                <button
                  type="button"
                  onClick={() => { setExactSearch(true); setPage(1); }}
                  className="font-semibold text-indigo-600 hover:underline dark:text-indigo-400"
                >
                  Search instead for &ldquo;{searchCorrection.original}&rdquo;
                </button>
              </p>
            )}
          </div>
          <div className="flex items-center gap-3">
            <div className="flex items-center gap-2 rounded-2xl border border-emerald-200 dark:border-emerald-500/30 bg-emerald-50/80 dark:bg-emerald-500/10 px-4 py-2.5 shadow-sm backdrop-blur-xl">
              <span className="relative flex h-2.5 w-2.5">
                <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-400 opacity-75" />
                <span className="relative inline-flex h-2.5 w-2.5 rounded-full bg-emerald-500" />
              </span>
              <span className="text-xs font-medium text-emerald-700 dark:text-emerald-300">Live Feed</span>
            </div>
          </div>
        </div>

        {/* Toolbar */}
        <div className="sticky top-4 z-30 flex flex-wrap items-center gap-3 rounded-2xl border border-white bg-white/80 dark:bg-gray-900/80 p-3 shadow-lg shadow-slate-200/50 dark:shadow-none backdrop-blur-xl">
          <div className="relative min-w-[200px] flex-1">
            <motion.div
              animate={{ scale: searchFocused ? 1.01 : 1 }}
              className="relative"
            >
              <IconSearch className="absolute left-3 top-1/2 z-10 -translate-y-1/2 text-slate-400 dark:text-gray-500" />
              <input
                value={search}
                onChange={(e) => { setSearch(e.target.value); setExactSearch(false); setPage(1); }}
                onFocus={() => setSearchFocused(true)}
                onBlur={() => setSearchFocused(false)}
                placeholder="Search products..."
                className="h-10 w-full rounded-xl border border-slate-200 dark:border-gray-700 bg-slate-50/80 dark:bg-gray-800/80 pl-9 pr-9 text-sm text-slate-800 dark:text-gray-100 placeholder-slate-400 dark:placeholder-gray-500 outline-none transition focus:border-indigo-300 dark:focus:border-indigo-500/50 focus:bg-white dark:focus:bg-gray-800 focus:ring-2 focus:ring-indigo-100 dark:focus:ring-indigo-500/30"
              />
              {search && (
                <button
                  onClick={() => { setSearch(""); setExactSearch(false); }}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 dark:text-gray-500 hover:text-slate-600 dark:hover:text-white"
                >
                  <IconX className="h-3.5 w-3.5" />
                </button>
              )}
            </motion.div>
          </div>

          <div className="flex gap-1 rounded-xl border border-slate-200 dark:border-gray-700 bg-slate-50/80 dark:bg-gray-800/80 p-1">
            {LAYOUTS.map(({ id, icon: Icon, label }) => (
              <button
                key={id}
                onClick={() => setLayout(id)}
                title={label}
                className={`grid h-8 w-8 place-items-center rounded-lg transition-all duration-300 ${
                  layout === id
                    ? "bg-indigo-600 text-white shadow-md shadow-indigo-200 dark:shadow-none"
                    : "text-slate-400 dark:text-gray-500 hover:bg-white dark:hover:bg-gray-800 hover:text-slate-700 dark:hover:text-white"
                }`}
              >
                <Icon />
              </button>
            ))}
          </div>

          <select
            value={sort}
            onChange={(event) => {
              setSort(event.target.value);
              setPage(1);
            }}
            aria-label="Sort listings"
            className="h-10 rounded-xl border border-slate-200 dark:border-gray-700 bg-slate-50/80 dark:bg-gray-800/80 px-3 text-sm text-slate-700 dark:text-gray-200 outline-none focus:border-indigo-300 dark:focus:border-indigo-500/50"
          >
            <option value="newest">Newest</option>
            <option value="relevance">Most relevant</option>
            <option value="price_asc">Price: low to high</option>
            <option value="price_desc">Price: high to low</option>
          </select>

          <button
            onClick={() => setFiltersOpen(true)}
            className="group flex h-10 items-center gap-2 rounded-xl border border-slate-200 dark:border-gray-700 bg-slate-50/80 dark:bg-gray-800/80 px-3.5 text-sm font-medium text-slate-600 dark:text-gray-300 transition hover:border-indigo-200 dark:hover:border-indigo-500/50 hover:bg-indigo-50 dark:hover:bg-indigo-500/10 hover:text-indigo-600"
          >
            <IconFilter />
            Filters
            <span className="flex h-5 w-5 items-center justify-center rounded-full bg-indigo-100 dark:bg-indigo-500/20 text-[10px] font-bold text-indigo-600 dark:text-indigo-400">
              {(category ? 1 : 0) + (condition ? 1 : 0) + (sellerType ? 1 : 0) + (location ? 1 : 0) + (sellingMethod ? 1 : 0) + (priceMin > 0 || priceMax > 0 ? 1 : 0)}
            </span>
          </button>
        </div>

        {/* Products */}
        <AnimatePresence mode="wait">
          {loading ? (
            <SkeletonGrid key="skeleton" layout={layout} />
          ) : filtered.length === 0 ? (
            <EmptyState key="empty" />
          ) : layout === "masonry" ? (
            <MasonryGrid
              key="masonry"
              items={filtered}
              compare={compare}
              onCompare={toggleCompare}
              onQuick={setQuickView}
              onWishlist={addWishlist}
              onAddCart={addCartItem}
            />
          ) : layout === "grid" ? (
            <StandardGrid
              key="grid"
              items={filtered}
              compare={compare}
              onCompare={toggleCompare}
              onQuick={setQuickView}
              onWishlist={addWishlist}
              onAddCart={addCartItem}
            />
          ) : layout === "list" ? (
            <ListView
              key="list"
              items={filtered}
              compare={compare}
              onCompare={toggleCompare}
              onQuick={setQuickView}
              onWishlist={addWishlist}
              onAddCart={addCartItem}
            />
          ) : layout === "compact" ? (
            <CompactGrid
              key="compact"
              items={filtered}
              compare={compare}
              onCompare={toggleCompare}
              onQuick={setQuickView}
              onWishlist={addWishlist}
              onAddCart={addCartItem}
            />
          ) : (
            <ImmersiveGrid
              key="immersive"
              items={filtered}
              compare={compare}
              onCompare={toggleCompare}
              onQuick={setQuickView}
              onWishlist={addWishlist}
              onAddCart={addCartItem}
            />
          )}
        </AnimatePresence>

        {!loading && total > 40 && (
          <div className="flex items-center justify-center gap-4 py-4">
            <button
              type="button"
              disabled={page <= 1}
              onClick={() => setPage((current) => Math.max(1, current - 1))}
              className="rounded-xl border border-slate-200 dark:border-gray-700 bg-white dark:bg-gray-900 px-4 py-2 text-sm text-slate-600 dark:text-gray-300 shadow-sm transition hover:bg-slate-50 dark:hover:bg-gray-800 disabled:opacity-40"
            >
              Previous
            </button>
            <span className="text-sm text-slate-500 dark:text-gray-400">Page {page} of {Math.ceil(total / 40)}</span>
            <button
              type="button"
              disabled={page >= Math.ceil(total / 40)}
              onClick={() => setPage((current) => Math.min(Math.ceil(total / 40), current + 1))}
              className="rounded-xl border border-slate-200 dark:border-gray-700 bg-white dark:bg-gray-900 px-4 py-2 text-sm text-slate-600 dark:text-gray-300 shadow-sm transition hover:bg-slate-50 dark:hover:bg-gray-800 disabled:opacity-40"
            >
              Next
            </button>
          </div>
        )}

        {/* Compare bar */}
        <AnimatePresence>
          {compare.length >= 2 && (
            <motion.div
              initial={{ y: 100, opacity: 0 }}
              animate={{ y: 0, opacity: 1 }}
              exit={{ y: 100, opacity: 0 }}
              className="fixed bottom-24 left-1/2 z-40 flex -translate-x-1/2 items-center gap-3 rounded-2xl border border-slate-200 dark:border-gray-700 bg-white/95 dark:bg-gray-900/95 px-4 py-3 shadow-2xl shadow-slate-300/50 dark:shadow-none backdrop-blur-xl lg:bottom-6"
            >
              <span className="flex items-center gap-2 text-sm font-semibold text-slate-700 dark:text-gray-200">
                <IconLayers className="text-indigo-500" />
                {compare.length} selected
              </span>
              <button
                type="button"
                onClick={() => setCompareOpen(true)}
                className="rounded-xl bg-indigo-600 px-3.5 py-1.5 text-sm font-semibold text-white shadow-md shadow-indigo-200 dark:shadow-none transition hover:bg-indigo-700"
              >
                Compare
              </button>
              <button
                onClick={() => setCompare([])}
                className="text-slate-400 dark:text-gray-500 transition hover:text-rose-500"
              >
                <IconX />
              </button>
            </motion.div>
          )}
        </AnimatePresence>

        {/* Filter Panel */}
        <AnimatePresence>
          {filtersOpen && (
            <FilterPanel
              onClose={() => setFiltersOpen(false)}
              categories={categories}
              category={category}
              setCategory={setCategory}
              priceMin={priceMin}
              priceMax={priceMax}
              setPriceMin={setPriceMin}
              setPriceMax={setPriceMax}
              condition={condition}
              setCondition={setCondition}
              sellerType={sellerType}
              setSellerType={setSellerType}
              location={location}
              setLocation={setLocation}
              sellingMethod={sellingMethod}
              setSellingMethod={setSellingMethod}
              resetPage={() => setPage(1)}
            />
          )}
        </AnimatePresence>

        {/* Quick View */}
        <AnimatePresence>
          {quickView && (
            <QuickView product={quickView} onClose={() => setQuickView(null)} />
          )}
        </AnimatePresence>
        {compareOpen && (
          <CompareDialog items={compare} onClose={() => setCompareOpen(false)} />
        )}
      </div>
    </div>
  );
}

/* ============================================================
   SUB-COMPONENTS
   ============================================================ */
function ProductActions({ p, compare, onCompare, onQuick, onWishlist, onAddCart }: any) {
  const inCompare = compare.find((c: any) => c.id === p.id);
  return (
    <div className="absolute inset-x-3 top-3 z-10 flex justify-end gap-1.5 opacity-0 transition-opacity duration-300 group-hover:opacity-100">
      <motion.button
        whileHover={{ scale: 1.15 }}
        whileTap={{ scale: 0.9 }}
        type="button"
        aria-label={`Add ${p.title} to wishlist`}
        onClick={(event) => {
          event.preventDefault();
          event.stopPropagation();
          onWishlist(p);
        }}
        className="grid h-8 w-8 place-items-center rounded-full bg-white/95 dark:bg-gray-900/95 text-slate-500 dark:text-gray-400 shadow-md backdrop-blur-xl transition hover:text-rose-500"
      >
        <IconHeart />
      </motion.button>
      <motion.button
        whileHover={{ scale: 1.15 }}
        whileTap={{ scale: 0.9 }}
        onClick={(e) => {
          e.preventDefault();
          e.stopPropagation();
          onCompare(p);
        }}
        className={`grid h-8 w-8 place-items-center rounded-full shadow-md backdrop-blur-xl transition ${
          inCompare ? "bg-indigo-600 text-white" : "bg-white/95 dark:bg-gray-900/95 text-slate-500 dark:text-gray-400 hover:text-indigo-600"
        }`}
      >
        <IconLayers />
      </motion.button>
      <motion.button
        whileHover={{ scale: 1.15 }}
        whileTap={{ scale: 0.9 }}
        onClick={(e) => {
          e.preventDefault();
          e.stopPropagation();
          onQuick(p);
        }}
        className="grid h-8 w-8 place-items-center rounded-full bg-white/95 dark:bg-gray-900/95 text-slate-500 dark:text-gray-400 shadow-md backdrop-blur-xl transition hover:text-indigo-600"
      >
        <IconEye />
      </motion.button>
      <motion.button
        whileHover={{ scale: 1.15 }}
        whileTap={{ scale: 0.9 }}
        type="button"
        aria-label={`Add ${p.title} to cart`}
        onClick={(event) => {
          event.preventDefault();
          event.stopPropagation();
          onAddCart(p);
        }}
        className="grid h-8 w-8 place-items-center rounded-full bg-white/95 dark:bg-gray-900/95 text-slate-500 dark:text-gray-400 shadow-md backdrop-blur-xl transition hover:text-emerald-600"
      >
        <IconCart />
      </motion.button>
    </div>
  );
}

function ProductCardShell({ children, delay = 0 }: { children: React.ReactNode; delay?: number }) {
  return (
    <motion.div
      initial={{ opacity: 0, y: 20 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ delay, duration: 0.4, ease: "easeOut" }}
      className="overflow-hidden rounded-2xl border border-slate-200/80 dark:border-gray-700 bg-white dark:bg-gray-900 shadow-sm transition-all duration-300 hover:border-slate-300 hover:shadow-lg hover:shadow-slate-200/60"
    >
      {children}
    </motion.div>
  );
}

function MasonryGrid({ items, compare, onCompare, onQuick, onWishlist, onAddCart }: any) {
  return (
    <div className="columns-2 gap-4 md:columns-3 lg:columns-4 [&>*]:mb-4">
      {items.map((p: any, idx: number) => (
        <Link
          key={p.id}
          to={`/product/${p.id}`}
          onClick={() => void trackRecommendationSignal("click", String(p.id))}
          className="group block break-inside-avoid"
        >
          <ProductCardShell delay={idx * 0.03}>
            <div className="relative">
              <ProductActions
                p={p}
                compare={compare}
                onCompare={onCompare}
                onQuick={onQuick}
                onWishlist={onWishlist}
                onAddCart={onAddCart}
              />
              <img
                src={p.images?.[0] || FALLBACK}
                alt={p.title}
                loading="lazy"
                className="w-full object-cover transition-transform duration-700 group-hover:scale-105"
                style={{ height: 180 + ((p.id || 0) % 3) * 60 }}
              />
              {p.is_auction && (
                <span className="absolute bottom-2 left-2 flex items-center gap-1 rounded-full border border-amber-200 dark:border-amber-500/30 bg-amber-50/95 dark:bg-amber-500/10 px-2 py-0.5 text-[10px] font-semibold text-amber-700 dark:text-amber-300 backdrop-blur-xl">
                  <IconZap /> Auction
                </span>
              )}
            </div>
            <div className="p-3">
              <h3 className="line-clamp-2 text-sm font-medium text-slate-800 dark:text-gray-100">
                {p.title}
              </h3>
              <p className="mt-1 font-semibold text-indigo-600 dark:text-indigo-400">
                {formatPrice(p.price)}
              </p>
              <p className="mt-1 flex items-center gap-1 text-xs text-slate-400 dark:text-gray-500">
                <IconMapPin /> {p.location || "Pakistan"}
              </p>
            </div>
          </ProductCardShell>
        </Link>
      ))}
    </div>
  );
}

function StandardGrid({ items, compare, onCompare, onQuick, onWishlist, onAddCart }: any) {
  return (
    <div className="grid grid-cols-2 gap-4 md:grid-cols-3 lg:grid-cols-4">
      {items.map((p: any, idx: number) => (
        <Link
          key={p.id}
          to={`/product/${p.id}`}
          onClick={() => void trackRecommendationSignal("click", String(p.id))}
          className="group"
        >
          <ProductCardShell delay={idx * 0.03}>
            <div className="relative">
              <ProductActions
                p={p}
                compare={compare}
                onCompare={onCompare}
                onQuick={onQuick}
                onWishlist={onWishlist}
                onAddCart={onAddCart}
              />
              <img
                src={p.images?.[0] || FALLBACK}
                alt={p.title}
                loading="lazy"
                className="aspect-square w-full object-cover transition-transform duration-700 group-hover:scale-105"
              />
              {p.is_auction && (
                <span className="absolute bottom-2 left-2 flex items-center gap-1 rounded-full border border-amber-200 dark:border-amber-500/30 bg-amber-50/95 dark:bg-amber-500/10 px-2 py-0.5 text-[10px] font-semibold text-amber-700 dark:text-amber-300 backdrop-blur-xl">
                  <IconZap /> Auction
                </span>
              )}
            </div>
            <div className="p-3">
              <h3 className="line-clamp-2 text-sm font-medium text-slate-800 dark:text-gray-100">
                {p.title}
              </h3>
              <p className="mt-1 font-semibold text-indigo-600 dark:text-indigo-400">
                {formatPrice(p.price)}
              </p>
            </div>
          </ProductCardShell>
        </Link>
      ))}
    </div>
  );
}

function ListView({ items, compare, onCompare, onQuick, onWishlist, onAddCart }: any) {
  return (
    <div className="space-y-3">
      {items.map((p: any, idx: number) => (
        <Link
          key={p.id}
          to={`/product/${p.id}`}
          onClick={() => void trackRecommendationSignal("click", String(p.id))}
          className="group block"
        >
          <ProductCardShell delay={idx * 0.03}>
            <div className="flex gap-4 p-3">
              <div className="relative">
                <ProductActions
                  p={p}
                  compare={compare}
                  onCompare={onCompare}
                  onQuick={onQuick}
                  onWishlist={onWishlist}
                  onAddCart={onAddCart}
                />
                <img
                  src={p.images?.[0] || FALLBACK}
                  alt={p.title}
                  loading="lazy"
                  className="h-32 w-32 flex-shrink-0 rounded-xl object-cover"
                />
              </div>
              <div className="flex flex-1 flex-col justify-between py-1">
                <div>
                  <h3 className="font-medium text-slate-800 dark:text-gray-100">
                    {p.title}
                  </h3>
                  <p className="mt-1 line-clamp-2 text-xs text-slate-400 dark:text-gray-500">
                    {p.description || "No description"}
                  </p>
                </div>
                <div className="flex items-center justify-between">
                  <p className="font-bold text-indigo-600 dark:text-indigo-400">{formatPrice(p.price)}</p>
                  <p className="flex items-center gap-1 text-xs text-slate-400 dark:text-gray-500">
                    <IconMapPin /> {p.location || "Pakistan"}
                  </p>
                </div>
              </div>
            </div>
          </ProductCardShell>
        </Link>
      ))}
    </div>
  );
}

function CompactGrid({ items, compare, onCompare, onQuick, onWishlist, onAddCart }: any) {
  return (
    <div className="grid grid-cols-3 gap-2 md:grid-cols-4 lg:grid-cols-6">
      {items.map((p: any, idx: number) => (
        <Link
          key={p.id}
          to={`/product/${p.id}`}
          onClick={() => void trackRecommendationSignal("click", String(p.id))}
          className="group"
        >
          <ProductCardShell delay={idx * 0.02}>
            <div className="relative">
              <ProductActions
                p={p}
                compare={compare}
                onCompare={onCompare}
                onQuick={onQuick}
                onWishlist={onWishlist}
                onAddCart={onAddCart}
              />
              <img
                src={p.images?.[0] || FALLBACK}
                alt={p.title}
                loading="lazy"
                className="aspect-square w-full object-cover"
              />
            </div>
            <div className="p-2">
              <h3 className="line-clamp-1 text-[11px] font-medium text-slate-800 dark:text-gray-100">{p.title}</h3>
              <p className="text-xs font-bold text-indigo-600 dark:text-indigo-400">
                {formatPrice(p.price)}
              </p>
            </div>
          </ProductCardShell>
        </Link>
      ))}
    </div>
  );
}

function ImmersiveGrid({ items, compare, onCompare, onQuick, onWishlist, onAddCart }: any) {
  return (
    <div className="space-y-5">
      {items.slice(0, 12).map((p: any, idx: number) => (
        <Link
          key={p.id}
          to={`/product/${p.id}`}
          onClick={() => void trackRecommendationSignal("click", String(p.id))}
          className="group block"
        >
          <motion.div
            initial={{ opacity: 0, scale: 0.98 }}
            animate={{ opacity: 1, scale: 1 }}
            transition={{ delay: idx * 0.05 }}
            className="relative h-72 overflow-hidden rounded-2xl border border-slate-200 dark:border-gray-700 shadow-sm"
          >
            <img
              src={p.images?.[0] || FALLBACK}
              alt={p.title}
              loading="lazy"
              className="absolute inset-0 h-full w-full object-cover transition-transform duration-[2s] group-hover:scale-110"
            />
            <div className="absolute inset-0 bg-gradient-to-t from-slate-900/80 via-slate-900/30 to-transparent" />
            <div className="absolute inset-x-0 bottom-0 p-6">
              <div className="mb-2 flex items-center gap-2">
                {p.is_auction && (
                  <span className="flex items-center gap-1 rounded-full border border-amber-200/50 dark:border-amber-500/30 bg-amber-50/95 dark:bg-amber-500/10 px-2 py-0.5 text-[10px] font-semibold text-amber-700 dark:text-amber-300 backdrop-blur-xl">
                    <IconZap /> Live Auction
                  </span>
                )}
                {p.trending && (
                  <span className="flex items-center gap-1 rounded-full border border-emerald-200/50 dark:border-emerald-500/30 bg-emerald-50/95 dark:bg-emerald-500/10 px-2 py-0.5 text-[10px] font-semibold text-emerald-700 dark:text-emerald-300 backdrop-blur-xl">
                    <IconTrending /> Trending
                  </span>
                )}
              </div>
              <h3 className="text-xl font-bold text-white">{p.title}</h3>
              <p className="mt-1 text-lg font-semibold text-cyan-300">{formatPrice(p.price)}</p>
            </div>
            <ProductActions
              p={p}
              compare={compare}
              onCompare={onCompare}
              onQuick={onQuick}
              onWishlist={onWishlist}
              onAddCart={onAddCart}
            />
          </motion.div>
        </Link>
      ))}
    </div>
  );
}

function CompareDialog({
  items,
  onClose,
}: {
  items: any[];
  onClose: () => void;
}) {
  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      role="dialog"
      aria-modal="true"
      aria-label="Compare products"
      onClick={onClose}
      className="fixed inset-0 z-50 grid place-items-center bg-slate-900/40 p-4 backdrop-blur-sm"
    >
      <motion.div
        initial={{ scale: 0.94, y: 20 }}
        animate={{ scale: 1, y: 0 }}
        exit={{ scale: 0.94, y: 20 }}
        onClick={(event) => event.stopPropagation()}
        className="w-full max-w-4xl overflow-x-auto rounded-2xl border border-slate-200 dark:border-gray-700 bg-white dark:bg-gray-900 p-5 shadow-2xl"
      >
        <div className="mb-4 flex items-center justify-between">
          <h2 className="flex items-center gap-2 text-lg font-bold text-slate-800 dark:text-gray-100">
            <IconLayers className="text-indigo-500" />
            Compare Products
          </h2>
          <button type="button" onClick={onClose} aria-label="Close comparison" className="text-slate-400 dark:text-gray-500 hover:text-slate-600 dark:hover:text-white">
            <IconX />
          </button>
        </div>
        <table className="w-full min-w-[560px] text-left text-sm">
          <thead>
            <tr>
              <th className="p-2 text-slate-400 dark:text-gray-500">Details</th>
              {items.map((item) => (
                <th key={item.id} className="p-2 text-slate-800 dark:text-gray-100">{item.title}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {[
              ["Price", (item: any) => formatPrice(item.price)],
              ["Category", (item: any) => item.category || "—"],
              ["Condition", (item: any) => displayCondition(item.condition) || "—"],
              ["Seller type", (item: any) => item.seller?.seller_type || "—"],
              ["Location", (item: any) => item.location || "—"],
              ["Selling method", (item: any) => item.is_auction ? "Live auction" : "Fixed price"],
            ].map(([label, value]: any) => (
              <tr key={label} className="border-t border-slate-100 dark:border-gray-800">
                <th className="p-2 font-medium text-slate-400 dark:text-gray-500">{label}</th>
                {items.map((item) => (
                  <td key={item.id} className="p-2 text-slate-600 dark:text-gray-300">{value(item)}</td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </motion.div>
    </motion.div>
  );
}

function SkeletonGrid({ layout }: { layout: Layout }) {
  const count = layout === "compact" ? 12 : 8;
  return (
    <div
      className={`grid gap-4 ${
        layout === "compact"
          ? "grid-cols-3 md:grid-cols-4 lg:grid-cols-6"
          : "grid-cols-2 md:grid-cols-3 lg:grid-cols-4"
      }`}
    >
      {Array.from({ length: count }).map((_, i) => (
        <motion.div
          key={i}
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          transition={{ delay: i * 0.04 }}
          className="animate-pulse overflow-hidden rounded-2xl border border-slate-200 dark:border-gray-700 bg-white dark:bg-gray-900 shadow-sm"
        >
          <div className="aspect-square bg-slate-100 dark:bg-gray-800" />
          <div className="space-y-2 p-3">
            <div className="h-3 rounded bg-slate-100 dark:bg-gray-800" />
            <div className="h-3 w-2/3 rounded bg-slate-100 dark:bg-gray-800" />
          </div>
        </motion.div>
      ))}
    </div>
  );
}

function EmptyState() {
  return (
    <motion.div
      initial={{ opacity: 0, y: 20 }}
      animate={{ opacity: 1, y: 0 }}
      className="py-24 text-center"
    >
      <motion.div
        animate={{ y: [0, -12, 0], rotate: [0, 5, -5, 0] }}
        transition={{ duration: 4, repeat: Infinity }}
        className="mx-auto flex h-20 w-20 items-center justify-center rounded-3xl border border-slate-200 dark:border-gray-700 bg-white dark:bg-gray-900 text-4xl shadow-sm"
      >
        🔍
      </motion.div>
      <p className="mt-6 text-lg font-medium text-slate-600 dark:text-gray-300">No products found</p>
      <p className="mt-1 text-sm text-slate-400 dark:text-gray-500">Try adjusting your filters or search query</p>
    </motion.div>
  );
}

function FilterPanel({
  onClose,
  categories,
  category,
  setCategory,
  priceMin,
  priceMax,
  setPriceMin,
  setPriceMax,
  condition,
  setCondition,
  sellerType,
  setSellerType,
  location,
  setLocation,
  sellingMethod,
  setSellingMethod,
  resetPage,
}: any) {
  const activeCount = (category ? 1 : 0) + (condition ? 1 : 0) + (sellerType ? 1 : 0) + (location ? 1 : 0) + (sellingMethod ? 1 : 0) + (priceMin > 0 || priceMax > 0 ? 1 : 0);
  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      onClick={onClose}
      className="fixed inset-0 z-50 flex justify-end bg-slate-900/30 backdrop-blur-sm"
    >
      <motion.div
        initial={{ x: 420 }}
        animate={{ x: 0 }}
        exit={{ x: 420 }}
        transition={{ type: "spring", damping: 30, stiffness: 300 }}
        onClick={(e) => e.stopPropagation()}
        className="h-full w-full max-w-sm overflow-y-auto border-l border-slate-200 dark:border-gray-700 bg-white dark:bg-gray-900 p-6 shadow-2xl"
      >
        <div className="mb-6 flex items-center justify-between">
          <h2 className="flex items-center gap-2 text-lg font-semibold text-slate-800 dark:text-gray-100">
            <IconFilter className="text-indigo-500" />
            Filters
            {activeCount > 0 && (
              <span className="flex h-5 w-5 items-center justify-center rounded-full bg-indigo-100 dark:bg-indigo-500/20 text-[10px] font-bold text-indigo-600 dark:text-indigo-400">
                {activeCount}
              </span>
            )}
          </h2>
          <button onClick={onClose} className="text-slate-400 dark:text-gray-500 hover:text-slate-600 dark:hover:text-white">
            <IconX />
          </button>
        </div>
        <div className="space-y-6">
          <div>
            <label className="text-sm font-medium text-slate-700 dark:text-gray-200">Category</label>
            <select
              value={category}
              onChange={(e) => {
                setCategory(e.target.value);
                resetPage();
              }}
              className="mt-2 h-10 w-full rounded-xl border border-slate-200 dark:border-gray-700 bg-slate-50 dark:bg-gray-800 px-3 text-sm text-slate-700 dark:text-gray-200 outline-none focus:border-indigo-300 dark:focus:border-indigo-500/50 focus:bg-white dark:focus:bg-gray-800"
            >
              <option value="">All Categories</option>
              {(categories.length ? categories : CATEGORY_NAMES).map((c: string) => (
                <option key={c}>{c}</option>
              ))}
            </select>
          </div>
          <div>
            <label className="text-sm font-medium text-slate-700 dark:text-gray-200">Price Range</label>
            <div className="mt-3 space-y-3">
              <div className="flex items-center gap-2">
                <input
                  type="number"
                  value={priceMin}
                  min={0}
                  onChange={(e) => {
                    setPriceMin(+e.target.value);
                    resetPage();
                  }}
                  className="h-9 w-full rounded-lg border border-slate-200 dark:border-gray-700 bg-slate-50 dark:bg-gray-800 px-2 text-xs text-slate-700 dark:text-gray-200 outline-none focus:border-indigo-300 dark:focus:border-indigo-500/50 focus:bg-white dark:focus:bg-gray-800"
                />
                <span className="text-xs text-slate-400 dark:text-gray-500">—</span>
                <input
                  type="number"
                  value={priceMax || ""}
                  placeholder="Any"
                  min={0}
                  onChange={(e) => {
                    setPriceMax(+e.target.value);
                    resetPage();
                  }}
                  className="h-9 w-full rounded-lg border border-slate-200 dark:border-gray-700 bg-slate-50 dark:bg-gray-800 px-2 text-xs text-slate-700 dark:text-gray-200 outline-none focus:border-indigo-300 dark:focus:border-indigo-500/50 focus:bg-white dark:focus:bg-gray-800"
                />
              </div>
              <div className="h-2 overflow-hidden rounded-full bg-slate-100 dark:bg-gray-800">
                <motion.div
                  className="h-full rounded-full bg-indigo-500"
                  initial={{ width: 0 }}
                  animate={{ width: priceMax > 0 ? `${Math.max(4, Math.min(100, ((priceMax - priceMin) / Math.max(priceMax, 1)) * 100))}%` : "100%" }}
                  transition={{ duration: 0.4 }}
                />
              </div>
            </div>
          </div>
          <div>
            <label className="text-sm font-medium text-slate-700 dark:text-gray-200">Condition</label>
            <select
              value={condition}
              onChange={(event) => {
                setCondition(event.target.value);
                resetPage();
              }}
              className="mt-2 h-10 w-full rounded-xl border border-slate-200 dark:border-gray-700 bg-slate-50 dark:bg-gray-800 px-3 text-sm text-slate-700 dark:text-gray-200 outline-none focus:border-indigo-300 dark:focus:border-indigo-500/50 focus:bg-white dark:focus:bg-gray-800"
            >
              <option value="">Any condition</option>
              <option value="New">New</option>
              <option value="Used">Used</option>
              <option value="Refurbished">Refurbished</option>
            </select>
          </div>
          <div>
            <label className="text-sm font-medium text-slate-700 dark:text-gray-200">Seller type</label>
            <select
              value={sellerType}
              onChange={(event) => {
                setSellerType(event.target.value);
                resetPage();
              }}
              className="mt-2 h-10 w-full rounded-xl border border-slate-200 dark:border-gray-700 bg-slate-50 dark:bg-gray-800 px-3 text-sm text-slate-700 dark:text-gray-200 outline-none focus:border-indigo-300 dark:focus:border-indigo-500/50 focus:bg-white dark:focus:bg-gray-800"
            >
              <option value="">All sellers</option>
              <option value="business">Business seller</option>
              <option value="individual">Individual seller</option>
            </select>
          </div>
          <div>
            <label className="text-sm font-medium text-slate-700 dark:text-gray-200">Location</label>
            <input
              value={location}
              onChange={(event) => {
                setLocation(event.target.value);
                resetPage();
              }}
              placeholder="City or area"
              className="mt-2 h-10 w-full rounded-xl border border-slate-200 dark:border-gray-700 bg-slate-50 dark:bg-gray-800 px-3 text-sm text-slate-700 dark:text-gray-200 placeholder-slate-400 dark:placeholder-gray-500 outline-none focus:border-indigo-300 dark:focus:border-indigo-500/50 focus:bg-white dark:focus:bg-gray-800"
            />
          </div>
          <div>
            <label className="text-sm font-medium text-slate-700 dark:text-gray-200">Selling method</label>
            <select
              value={sellingMethod}
              onChange={(event) => {
                setSellingMethod(event.target.value);
                resetPage();
              }}
              className="mt-2 h-10 w-full rounded-xl border border-slate-200 dark:border-gray-700 bg-slate-50 dark:bg-gray-800 px-3 text-sm text-slate-700 dark:text-gray-200 outline-none focus:border-indigo-300 dark:focus:border-indigo-500/50 focus:bg-white dark:focus:bg-gray-800"
            >
              <option value="">All listings</option>
              <option value="fixed">Fixed price</option>
              {BIDDING_ENABLED && <option value="auction">Live auction</option>}
            </select>
          </div>
          <button
            onClick={onClose}
            className="h-11 w-full rounded-xl bg-indigo-600 font-semibold text-white shadow-md shadow-indigo-200 dark:shadow-none transition hover:bg-indigo-700"
          >
            Apply Filters
          </button>
        </div>
      </motion.div>
    </motion.div>
  );
}

function QuickView({ product, onClose }: any) {
  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      onClick={onClose}
      className="fixed inset-0 z-50 grid place-items-center bg-slate-900/40 p-4 backdrop-blur-sm"
    >
      <motion.div
        initial={{ scale: 0.94, y: 20 }}
        animate={{ scale: 1, y: 0 }}
        exit={{ scale: 0.94, y: 20 }}
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-2xl overflow-hidden rounded-2xl border border-slate-200 dark:border-gray-700 bg-white dark:bg-gray-900 shadow-2xl"
      >
        <div className="grid grid-cols-1 sm:grid-cols-2">
          <div className="relative">
            <img
              src={product.images?.[0] || FALLBACK}
              alt={product.title}
              className="h-64 w-full object-cover sm:h-full"
            />
            {product.is_auction && (
              <span className="absolute left-3 top-3 flex items-center gap-1 rounded-full border border-amber-200 dark:border-amber-500/30 bg-amber-50/95 dark:bg-amber-500/10 px-2.5 py-1 text-[10px] font-semibold text-amber-700 dark:text-amber-300 backdrop-blur-xl">
                <IconZap /> Live Auction
              </span>
            )}
          </div>
          <div className="p-5">
            <div className="flex items-start justify-between">
              <h3 className="text-lg font-bold text-slate-800 dark:text-gray-100">{product.title}</h3>
              <button onClick={onClose} className="text-slate-400 dark:text-gray-500 hover:text-slate-600 dark:hover:text-white">
                <IconX />
              </button>
            </div>
            <p className="mt-2 text-2xl font-bold text-indigo-600 dark:text-indigo-400">
              {formatPrice(product.price)}
            </p>
            <p className="mt-3 line-clamp-4 text-sm text-slate-500 dark:text-gray-400">
              {product.description || "No description available."}
            </p>
            <div className="mt-4 flex items-center gap-2 text-xs text-slate-400 dark:text-gray-500">
              <IconMapPin /> {product.location || "Pakistan"}
            </div>
            <Link
              to={`/product/${product.id}`}
              className="mt-5 block rounded-xl bg-indigo-600 py-2.5 text-center font-semibold text-white shadow-md shadow-indigo-200 dark:shadow-none transition hover:bg-indigo-700"
            >
              View Full Details
            </Link>
          </div>
        </div>
      </motion.div>
    </motion.div>
  );
}
