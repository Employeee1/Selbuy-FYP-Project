import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router";
import { AlertCircle, LoaderCircle, ShoppingCart, Sparkles } from "lucide-react";
import { API_BASE } from "../../lib/api";
import { getRecommendationHeaders, trackRecommendationSignal } from "../../lib/recommendationSignals";
import { useCart } from "../../context/CartContext";

type Product = {
  id: string;
  title: string;
  price: number | string;
  images?: string[];
  category?: string;
  location?: string;
  recommendation_reason?: string;
};

export default function RecommendationShelf({ title = "Recommended for you", limit = 6 }: { title?: string; limit?: number }) {
  const [products, setProducts] = useState<Product[]>([]);
  const [source, setSource] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const { addToCart } = useCart();

  const load = useCallback(async (signal?: AbortSignal) => {
    setError("");
    try {
      const response = await fetch(`${API_BASE}/recommendations?n=${limit}`, {
        credentials: "include",
        cache: "no-store",
        headers: getRecommendationHeaders(),
        signal,
      });
      const result = await response.json();
      if (!response.ok || !result.success || !Array.isArray(result.data)) {
        throw new Error(result.message || "Recommendations could not be loaded");
      }
      setProducts(result.data);
      setSource(String(result.source || "popular"));
    } catch (requestError) {
      if (requestError instanceof DOMException && requestError.name === "AbortError") return;
      setError(requestError instanceof Error ? requestError.message : "Recommendations could not be loaded");
    } finally {
      if (!signal?.aborted) setLoading(false);
    }
  }, [limit]);

  useEffect(() => {
    const controller = new AbortController();
    void load(controller.signal);
    let timer: number | undefined;
    const refresh = () => {
      if (timer) window.clearTimeout(timer);
      timer = window.setTimeout(() => void load(), 180);
    };
    window.addEventListener("selbuy:recommendation-signal", refresh);
    window.addEventListener("selbuy:recommendation-refresh", refresh);
    window.addEventListener("focus", refresh);
    return () => {
      controller.abort();
      if (timer) window.clearTimeout(timer);
      window.removeEventListener("selbuy:recommendation-signal", refresh);
      window.removeEventListener("selbuy:recommendation-refresh", refresh);
      window.removeEventListener("focus", refresh);
    };
  }, [load]);

  const handleAdd = async (product: Product) => {
    setNotice("");
    const result = await addToCart({ id: product.id });
    setNotice(result.ok ? `${product.title} added to cart` : result.message || "Could not add this item");
  };

  return (
    <section className="rounded-2xl border border-indigo-100 bg-gradient-to-br from-white to-indigo-50/50 p-4 shadow-sm sm:p-5 dark:border-white/10 dark:from-gray-900 dark:to-gray-900" aria-label={title}>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="flex items-center gap-2 text-lg font-bold text-slate-900 dark:text-white"><Sparkles size={18} className="text-indigo-600 dark:text-indigo-400" />{title}</h2>
          <p className="mt-1 text-xs text-slate-500 dark:text-gray-400">Suggestions update from your browsing, wishlist, and cart activity.</p>
        </div>
        {!loading && products.length > 0 && <span className="rounded-full bg-white px-3 py-1 text-xs font-medium capitalize text-indigo-700 shadow-sm dark:bg-white/10 dark:text-gray-200">{source === "hybrid" || source === "selbuy_live_content" ? "AI matched to your activity" : source === "popular" ? "Trending now" : source.replace(/_/g, " ")}</span>}
      </div>
      {loading ? (
        <div className="flex items-center gap-2 py-8 text-sm text-slate-500"><LoaderCircle size={17} className="animate-spin" />Loading recommendations…</div>
      ) : error ? (
        <div className="flex flex-wrap items-center gap-3 rounded-xl bg-rose-50 p-3 text-sm text-rose-700 dark:bg-rose-500/10 dark:text-rose-300" role="alert"><AlertCircle size={16} />{error}<button onClick={() => { setLoading(true); void load(); }} className="font-semibold underline">Retry</button></div>
      ) : products.length === 0 ? (
        <p className="rounded-xl bg-white/80 p-4 text-sm text-slate-500 dark:bg-white/5 dark:text-gray-400">No active products are available for recommendations yet.</p>
      ) : (
        <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
          {products.map((product) => (
            <article key={product.id} className="group flex flex-col overflow-hidden rounded-xl border border-slate-100 bg-white shadow-sm dark:border-white/10 dark:bg-gray-800 transition hover:-translate-y-0.5 hover:shadow-lg">
              <Link to={`/product/${product.id}`} onClick={() => void trackRecommendationSignal("click", product.id)} className="block">
                <div className="aspect-[4/3] overflow-hidden bg-slate-100 dark:bg-gray-700">
                  {product.images?.[0] ? <img src={product.images[0]} alt={product.title} loading="lazy" className="h-full w-full object-cover transition duration-300 group-hover:scale-105" onError={(event) => { event.currentTarget.style.visibility = "hidden"; }} /> : <div className="grid h-full place-items-center text-xs text-slate-400">Image unavailable</div>}
                </div>
                <div className="p-3">
                  <p className="line-clamp-1 text-sm font-semibold text-slate-800 dark:text-gray-100">{product.title}</p>
                  <p className="mt-1 text-sm font-bold text-indigo-700 dark:text-white">Rs. {Number(product.price || 0).toLocaleString("en-PK")}</p>
                  {product.category && <p className="mt-1 line-clamp-1 text-[11px] text-slate-500 dark:text-gray-400">{product.category}</p>}
                  {product.recommendation_reason && <p className="mt-1 line-clamp-2 text-[11px] font-medium text-indigo-600 dark:text-indigo-300">{product.recommendation_reason}</p>}
                </div>
              </Link>
              <button type="button" onClick={() => void handleAdd(product)} className="mx-3 mb-3 mt-auto inline-flex self-start items-center gap-1.5 rounded-lg bg-indigo-600 px-2.5 py-1.5 text-xs font-semibold text-white transition hover:bg-indigo-700"><ShoppingCart size={13} />Add to cart</button>
            </article>
          ))}
        </div>
      )}
      {notice && <p className="mt-3 text-xs font-medium text-emerald-700 dark:text-emerald-400" role="status">{notice}</p>}
    </section>
  );
}
