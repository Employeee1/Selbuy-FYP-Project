import "../layout/storeSkin.css";
import { useNavigate, Link } from "react-router-dom";
import { useEffect, useState } from "react";
import { motion, AnimatePresence } from "framer-motion";
import {
  ShoppingCart,
  Trash2,
  Plus,
  Minus,
  ArrowLeft,
  Package,
  ShieldCheck,
  Truck,
  CreditCard,
  Heart,
  ChevronRight,
  Sparkles,
  AlertCircle,
} from "lucide-react";
import { useCart } from "../context/CartContext";
import { API_BASE } from "../lib/api";
import { getRecommendationHeaders, trackRecommendationSignal } from "../lib/recommendationSignals";

/* ============================================================
   CART PAGE — Advanced Premium Light UI
   ============================================================ */

const FALLBACK =
  "https://images.unsplash.com/photo-1441986300917-64674bd600d8?w=600&q=80";

type RecommendationProduct = {
  id: string;
  title?: string;
  price?: number | string;
  images?: string[];
};
type WishlistResponseItem = { id?: string; product?: { id?: string } };

function formatPrice(value: number | string | undefined) {
  return `Rs. ${Number(value || 0).toLocaleString("en-PK")}`;
}

export default function CartPage() {
  const {
    cart,
    loading,
    error,
    removeFromCart,
    updateQty,
    totalItems,
    totalPrice,
  } = useCart();

  const navigate = useNavigate();
  const [wishlist, setWishlist] = useState<Set<string>>(new Set());
  const [wishlistError, setWishlistError] = useState("");
  const [suggested, setSuggested] = useState<RecommendationProduct[]>([]);
  const [suggestionError, setSuggestionError] = useState("");
  const [removingId, setRemovingId] = useState<string | null>(null);

  useEffect(() => {
    const headers = getRecommendationHeaders();
    const options = { credentials: "include" as const, headers };
    fetch(`${API_BASE}/wishlist`, options)
      .then(async (response) => {
        const result = await response.json();
        if (!response.ok || !result.success) throw new Error(result.message || "Unable to load wishlist");
        const items = Array.isArray(result.data) ? result.data as WishlistResponseItem[] : [];
        const ids = items.map((item) => String(item.product?.id || item.id || "")).filter(Boolean);
        setWishlist(new Set(ids));
      })
      .catch((loadError) => setWishlistError(loadError instanceof Error ? loadError.message : "Unable to load wishlist"));

    let active = true;
    const loadRecommendations = async () => {
      try {
        const response = await fetch(`${API_BASE}/recommendations?n=4`, {
          ...options,
          cache: "no-store",
        });
        const result = await response.json();
        if (!response.ok || !result.success || !Array.isArray(result.data)) {
          throw new Error(result.message || "Unable to load recommendations");
        }
        if (active) {
          setSuggested(result.data);
          setSuggestionError("");
        }
      } catch (loadError) {
        if (active) setSuggestionError(loadError instanceof Error ? loadError.message : "Unable to load recommendations");
      }
    };
    const refresh = () => void loadRecommendations();
    void loadRecommendations();
    window.addEventListener("selbuy:recommendation-signal", refresh);
    window.addEventListener("selbuy:recommendation-refresh", refresh);
    window.addEventListener("focus", refresh);
    return () => {
      active = false;
      window.removeEventListener("selbuy:recommendation-signal", refresh);
      window.removeEventListener("selbuy:recommendation-refresh", refresh);
      window.removeEventListener("focus", refresh);
    };
  }, []);

  const handleRemove = (id: string) => {
    setRemovingId(id);
    setTimeout(() => {
      removeFromCart(id);
      setRemovingId(null);
    }, 200);
  };

  const toggleWishlist = async (productId: string) => {
    if (!productId) return;
    const saved = wishlist.has(productId);
    try {
      const response = await fetch(
        saved ? `${API_BASE}/wishlist/${encodeURIComponent(productId)}` : `${API_BASE}/wishlist`,
        {
          method: saved ? "DELETE" : "POST",
          credentials: "include",
          headers: { ...getRecommendationHeaders(), "Content-Type": "application/json" },
          ...(!saved ? { body: JSON.stringify({ productId }) } : {}),
        }
      );
      const result = await response.json();
      if (!response.ok || !result.success) throw new Error(result.message || "Unable to update wishlist");
      setWishlist((current) => {
        const next = new Set(current);
        if (saved) next.delete(productId);
        else next.add(productId);
        return next;
      });
      void trackRecommendationSignal(saved ? "wishlist_remove" : "wishlist", productId);
      setWishlistError("");
    } catch (wishlistUpdateError) {
      setWishlistError(wishlistUpdateError instanceof Error ? wishlistUpdateError.message : "Unable to update wishlist");
    }
  };

  /* -------------------- Loading -------------------- */
  if (loading) {
    return (
      <div className="store-skin flex min-h-screen items-center justify-center bg-white dark:bg-gradient-to-br dark:from-gray-950 dark:via-gray-950 dark:to-gray-900">
        <div className="flex flex-col items-center gap-4">
          <div className="relative h-14 w-14">
            <div className="absolute inset-0 animate-ping rounded-full border-2 border-blue-300/50 dark:border-blue-500/30" />
            <div className="h-14 w-14 animate-spin rounded-full border-2 border-transparent border-t-blue-600 border-r-blue-400" />
          </div>
          <span className="text-sm text-slate-500 dark:text-gray-400">Loading your cart...</span>
        </div>
      </div>
    );
  }

  /* -------------------- Empty State -------------------- */
  if (!cart || cart.length === 0) {
    return (
      <div className="store-skin flex min-h-screen flex-col items-center justify-center bg-white dark:bg-gradient-to-br dark:from-gray-950 dark:via-gray-950 dark:to-gray-900 px-6 text-center">
        {error && (
          <p
            role="alert"
            className="mb-6 flex max-w-md items-center gap-2 rounded-xl border border-red-200 dark:border-red-500/30 bg-red-50 dark:bg-red-500/10 px-4 py-3 text-sm text-red-700 dark:text-red-300"
          >
            <AlertCircle size={16} />
            {error}
          </p>
        )}

        <motion.div
          initial={{ scale: 0.8, opacity: 0 }}
          animate={{ scale: 1, opacity: 1 }}
          transition={{ type: "spring", stiffness: 200, damping: 20 }}
          className="mb-6 flex h-24 w-24 items-center justify-center rounded-3xl border border-slate-200 dark:border-gray-700 bg-white dark:bg-gray-900 shadow-lg shadow-slate-200/50 dark:shadow-none"
        >
          <Package size={48} className="text-slate-300" />
        </motion.div>

        <h2 className="mb-2 text-2xl font-bold text-slate-900 dark:text-white">
          Your cart is empty
        </h2>
        <p className="mb-8 max-w-sm text-sm text-slate-500 dark:text-gray-400">
          Looks like you haven't added anything yet. Discover products you'll love.
        </p>

        <Link
          to="/"
          className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-blue-600 to-blue-500 px-6 py-3 text-sm font-semibold text-white shadow-lg shadow-blue-200 dark:shadow-none transition hover:shadow-blue-300"
        >
          Start Shopping
          <ChevronRight size={16} />
        </Link>
      </div>
    );
  }

  /* -------------------- Main Cart -------------------- */
  return (
    <div className="store-skin min-h-screen bg-white dark:bg-gradient-to-br dark:from-gray-950 dark:via-gray-950 dark:to-gray-900 text-slate-900 dark:text-white">
      {/* Ambient background */}
      <div className="pointer-events-none fixed inset-0 overflow-hidden">
        <div className="absolute hidden dark:block -left-40 -top-40 h-[400px] w-[400px] rounded-full bg-blue-200/20 blur-[120px]" />
        <div className="absolute hidden dark:block -right-40 top-1/3 h-[400px] w-[400px] rounded-full bg-indigo-200/15 blur-[120px]" />
      </div>

      <style>{`
        @media (max-width: 880px) {
          .cart-layout { grid-template-columns: 1fr !important; }
          .cart-summary { position: static !important; }
        }
      `}</style>

      {/* Header */}
      <header className="sticky top-0 z-20 border-b border-slate-200 dark:border-gray-700 bg-white/85 dark:bg-gray-900/85 backdrop-blur-xl">
        <div className="mx-auto flex max-w-6xl items-center gap-4 px-6 py-4">
          <button
            type="button"
            onClick={() => navigate(-1)}
            className="flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-sm font-medium text-slate-500 dark:text-gray-400 transition hover:bg-slate-100 dark:hover:bg-gray-800 hover:text-slate-700 dark:hover:text-white"
          >
            <ArrowLeft size={18} />
            Back
          </button>

          <div className="h-5 w-px bg-slate-200 dark:bg-gray-700" />

          <h1 className="flex items-center gap-2 text-lg font-semibold text-slate-900 dark:text-white">
            <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-gradient-to-br from-blue-500 to-blue-600 text-white shadow-sm">
              <ShoppingCart size={16} />
            </span>
            Shopping Cart
            <span className="rounded-full bg-blue-50 dark:bg-blue-500/10 px-2 py-0.5 text-xs font-semibold text-blue-600 dark:text-blue-400">
              {totalItems} {totalItems === 1 ? "item" : "items"}
            </span>
          </h1>
        </div>
      </header>

      <main
        className="cart-layout relative mx-auto grid max-w-6xl gap-6 px-6 py-8"
        style={{ gridTemplateColumns: "minmax(0, 1fr) 360px" }}
      >
        <ol aria-label="Checkout progress" className="col-span-full grid grid-cols-3 gap-2 rounded-2xl border border-white bg-white/80 dark:bg-gray-900/80 p-2.5 shadow-sm shadow-slate-200/40 dark:shadow-none backdrop-blur-xl sm:gap-3 sm:p-3">
          {[
            { label: "Shopping cart", active: true },
            { label: "Delivery details", active: false },
            { label: "Order placed", active: false },
          ].map((step, index) => (
            <li
              key={step.label}
              aria-current={step.active ? "step" : undefined}
              className={`flex min-w-0 items-center gap-2 rounded-xl px-2 py-2 sm:gap-3 sm:px-3 ${
                step.active
                  ? "bg-indigo-50 dark:bg-indigo-500/10 text-indigo-700 dark:text-indigo-300"
                  : "text-slate-400 dark:text-gray-500"
              }`}
            >
              <span className={`grid h-7 w-7 shrink-0 place-items-center rounded-full text-xs font-bold ${
                step.active
                  ? "bg-indigo-600 text-white shadow-sm shadow-indigo-200 dark:shadow-none"
                  : "border border-slate-200 dark:border-gray-700 bg-white dark:bg-gray-900 text-slate-400 dark:text-gray-500"
              }`}>
                {index + 1}
              </span>
              <span className={`truncate text-[10px] font-semibold sm:text-xs ${
                step.active ? "text-indigo-700 dark:text-indigo-300" : "text-slate-500 dark:text-gray-400"
              }`}>
                {step.label}
              </span>
            </li>
          ))}
        </ol>

        {error && (
          <p
            role="alert"
            className="col-span-full flex items-center gap-2 rounded-xl border border-red-200 dark:border-red-500/30 bg-red-50 dark:bg-red-500/10 px-4 py-3 text-sm text-red-700 dark:text-red-300"
          >
            <AlertCircle size={16} />
            {error}
          </p>
        )}

        {/* ---------------- Cart Items ---------------- */}
        <section className="space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold uppercase tracking-wider text-slate-500 dark:text-gray-400">
              Your Items
            </h2>
            <span className="text-xs text-slate-400 dark:text-gray-500">
              {cart.length} {cart.length === 1 ? "product" : "products"}
            </span>
          </div>

          <AnimatePresence initial={false}>
            {cart.map((item, idx) => {
              const cartId = String(item.cart_id || item.id || item.product_id || "");
              const productId = String(item.product_id || item.product?.id || item.id || "");
              const maxStock = Number(item.product?.stock ?? 99);
              const isRemoving = removingId === cartId;
              const itemSubtotal = Number(item.price || 0) * Number(item.quantity || 1);

              return (
                <motion.article
                  key={item.cart_id || item.id}
                  layout
                  initial={{ opacity: 0, y: 12 }}
                  animate={{
                    opacity: isRemoving ? 0.4 : 1,
                    y: 0,
                    scale: isRemoving ? 0.97 : 1,
                  }}
                  exit={{ opacity: 0, x: -40, scale: 0.95 }}
                  transition={{ duration: 0.2, delay: idx * 0.03 }}
                  className="group relative flex gap-4 overflow-hidden rounded-2xl border border-slate-200 dark:border-gray-700 bg-white dark:bg-gray-900 p-4 shadow-sm transition-shadow hover:shadow-md"
                >
                  {/* Product image */}
                  <div className="relative h-24 w-24 flex-shrink-0 overflow-hidden rounded-xl bg-slate-100 dark:bg-gray-800 sm:h-28 sm:w-28">
                    <img
                      src={item.images?.[0] || FALLBACK}
                      alt={item.title || "Product"}
                      onError={(e) => {
                        e.currentTarget.onerror = null;
                        e.currentTarget.src = FALLBACK;
                      }}
                      className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-105"
                    />
                    <button
                      type="button"
                      onClick={() => void toggleWishlist(productId)}
                      className={`absolute right-1.5 top-1.5 flex h-7 w-7 items-center justify-center rounded-full bg-white/95 dark:bg-gray-900/95 shadow-sm backdrop-blur transition ${
                        wishlist.has(productId)
                          ? "text-rose-500"
                          : "text-slate-400 dark:text-gray-500 hover:text-rose-400"
                      }`}
                      aria-label="Save to wishlist"
                    >
                      <Heart
                        size={13}
                        fill={
                          wishlist.has(productId)
                            ? "currentColor"
                            : "none"
                        }
                      />
                    </button>
                  </div>

                  {/* Details */}
                  <div className="flex min-w-0 flex-1 flex-col justify-between">
                    <div>
                      <div className="flex items-start justify-between gap-3">
                        <h3 className="line-clamp-2 text-sm font-semibold text-slate-900 dark:text-white sm:text-base">
                          {item.title}
                        </h3>
                        <button
                          type="button"
                          onClick={() => handleRemove(cartId)}
                          className="flex h-8 w-8 flex-shrink-0 items-center justify-center rounded-lg text-slate-400 dark:text-gray-500 transition hover:bg-rose-50 dark:hover:bg-rose-500/10 hover:text-rose-500"
                          aria-label="Remove item"
                        >
                          <Trash2 size={15} />
                        </button>
                      </div>

                      {item.product?.category && (
                        <p className="mt-0.5 text-xs text-slate-400 dark:text-gray-500">
                          {item.product.category}
                        </p>
                      )}

                      <div className="mt-2 flex items-center gap-2">
                        <p className="text-base font-bold text-blue-600 dark:text-blue-400 sm:text-lg">
                          {formatPrice(item.price)}
                        </p>
                        <span className="text-xs text-slate-400 dark:text-gray-500">
                          × {item.quantity} ={" "}
                          <span className="font-semibold text-slate-600 dark:text-gray-300">
                            {formatPrice(itemSubtotal)}
                          </span>
                        </span>
                      </div>
                    </div>

                    {/* Qty controls + stock badge */}
                    <div className="mt-3 flex flex-wrap items-center gap-3">
                      <div className="inline-flex items-center overflow-hidden rounded-lg border border-slate-200 dark:border-gray-700 bg-white dark:bg-gray-900">
                        <button
                          type="button"
                          aria-label="Decrease quantity"
                          disabled={item.quantity <= 1}
                          onClick={() =>
                            updateQty(cartId, item.quantity - 1)
                          }
                          className="flex h-8 w-8 items-center justify-center text-slate-600 dark:text-gray-300 transition hover:bg-slate-50 dark:hover:bg-gray-800 disabled:cursor-not-allowed disabled:opacity-40"
                        >
                          <Minus size={13} />
                        </button>
                        <span className="flex h-8 min-w-[36px] items-center justify-center border-x border-slate-200 dark:border-gray-700 text-sm font-semibold text-slate-900 dark:text-white">
                          {item.quantity}
                        </span>
                        <button
                          type="button"
                          aria-label="Increase quantity"
                          disabled={item.quantity >= maxStock}
                          onClick={() =>
                            updateQty(cartId, item.quantity + 1)
                          }
                          className="flex h-8 w-8 items-center justify-center text-slate-600 dark:text-gray-300 transition hover:bg-slate-50 dark:hover:bg-gray-800 disabled:cursor-not-allowed disabled:opacity-40"
                        >
                          <Plus size={13} />
                        </button>
                      </div>

                      {maxStock <= 5 && maxStock > 0 && (
                        <span className="inline-flex items-center gap-1 rounded-full bg-amber-50 dark:bg-amber-500/10 px-2 py-0.5 text-[10px] font-semibold text-amber-700 dark:text-amber-300">
                          <AlertCircle size={10} />
                          Only {maxStock} left
                        </span>
                      )}
                      {maxStock === 0 && (
                        <span className="inline-flex items-center gap-1 rounded-full bg-rose-50 dark:bg-rose-500/10 px-2 py-0.5 text-[10px] font-semibold text-rose-700 dark:text-rose-300">
                          Out of stock
                        </span>
                      )}
                    </div>
                  </div>
                </motion.article>
              );
            })}
          </AnimatePresence>

          {/* Trust badges */}
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            {[
              {
                icon: ShieldCheck,
                title: "Order tracking",
                desc: "Follow status in your order history",
                color: "text-emerald-600 dark:text-emerald-400 bg-emerald-50 dark:bg-emerald-500/10",
              },
              {
                icon: Truck,
                title: "Seller fulfillment",
                desc: "Seller updates processing and delivery",
                color: "text-blue-600 dark:text-blue-400 bg-blue-50 dark:bg-blue-500/10",
              },
              {
                icon: CreditCard,
                title: "Payment options",
                desc: "Cash on delivery or bank transfer",
                color: "text-purple-600 dark:text-purple-400 bg-purple-50 dark:bg-purple-500/10",
              },
            ].map((b) => (
              <div
                key={b.title}
                className="flex items-center gap-3 rounded-xl border border-slate-200 dark:border-gray-700 bg-white dark:bg-gray-900 p-3"
              >
                <span
                  className={`flex h-9 w-9 flex-shrink-0 items-center justify-center rounded-lg ${b.color}`}
                >
                  <b.icon size={16} />
                </span>
                <div className="min-w-0">
                  <p className="text-xs font-semibold text-slate-800 dark:text-gray-100">
                    {b.title}
                  </p>
                  <p className="truncate text-[11px] text-slate-400 dark:text-gray-500">{b.desc}</p>
                </div>
              </div>
            ))}
          </div>

          {wishlistError && <p role="alert" className="text-xs text-rose-600 dark:text-rose-400">{wishlistError}</p>}
          {suggested.length > 0 && (
            <div className="pt-4">
              <div className="mb-3 flex items-center gap-2">
                <Sparkles size={14} className="text-amber-500" />
                <h3 className="text-sm font-semibold text-slate-700 dark:text-gray-200">Recommended for you</h3>
              </div>
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                {suggested.map((product) => (
                  <Link key={product.id} to={`/product/${product.id}`} className="group overflow-hidden rounded-xl border border-slate-200 dark:border-gray-700 bg-white dark:bg-gray-900 shadow-sm transition hover:shadow-md">
                    <div className="aspect-square overflow-hidden bg-slate-100 dark:bg-gray-800">
                      <img src={product.images?.[0] || FALLBACK} alt={product.title || "Product"} className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-110" />
                    </div>
                    <div className="p-2.5">
                      <p className="line-clamp-2 text-[11px] font-medium text-slate-800 dark:text-gray-100">{product.title}</p>
                      <p className="mt-1 text-xs font-bold text-blue-600 dark:text-blue-400">{formatPrice(product.price)}</p>
                    </div>
                  </Link>
                ))}
              </div>
            </div>
          )}
          {suggestionError && suggested.length === 0 && <div className="flex items-center gap-2 text-xs text-rose-600 dark:text-rose-400" role="status"><AlertCircle size={14} />{suggestionError}<button type="button" onClick={() => window.dispatchEvent(new Event("selbuy:recommendation-refresh"))} className="font-semibold underline">Retry</button></div>}
        </section>

        {/* ---------------- Summary ---------------- */}
        <aside className="cart-summary h-fit space-y-4 lg:sticky lg:top-24">
          {/* Order Summary */}
          <div className="overflow-hidden rounded-2xl border border-slate-200 dark:border-gray-700 bg-white dark:bg-gray-900 shadow-sm">
            <div className="border-b border-slate-100 dark:border-gray-800 px-4 py-3">
              <h2 className="text-sm font-semibold text-slate-800 dark:text-gray-100">
                Order Summary
              </h2>
            </div>

            <div className="space-y-3 p-4 text-sm">
              <div className="flex items-center justify-between text-slate-600 dark:text-gray-300">
                <span>Subtotal ({totalItems} items)</span>
                <span className="font-medium text-slate-800 dark:text-gray-100">
                  {formatPrice(totalPrice)}
                </span>
              </div>


              <div className="border-t border-slate-200 dark:border-gray-700 pt-3">
                <div className="flex items-baseline justify-between">
                  <span className="text-sm font-semibold text-slate-700 dark:text-gray-200">
                    Total
                  </span>
                  <span className="text-xl font-bold text-blue-600 dark:text-blue-400">
                    {formatPrice(totalPrice)}
                  </span>
                </div>
                <p className="mt-1 text-[10px] text-slate-400 dark:text-gray-500">
                  Product total; taxes and delivery are not added by checkout.
                </p>
              </div>
            </div>

            <div className="border-t border-slate-100 dark:border-gray-800 p-4">
              <button
                type="button"
                onClick={() => navigate("/checkout")}
                className="group flex w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-blue-600 to-indigo-600 py-3 text-sm font-semibold text-white shadow-lg shadow-blue-200 dark:shadow-none transition hover:shadow-blue-300"
              >
                Proceed to Checkout
                <ChevronRight
                  size={16}
                  className="transition-transform group-hover:translate-x-0.5"
                />
              </button>
              <button
                type="button"
                onClick={() => navigate("/buyer/browse")}
                className="mt-2 w-full rounded-xl border border-slate-200 dark:border-gray-700 py-2.5 text-sm font-medium text-slate-600 dark:text-gray-300 transition hover:bg-slate-50 dark:hover:bg-gray-800"
              >
                Continue Shopping
              </button>
            </div>
          </div>

          {/* Payment methods */}
          <div className="rounded-2xl border border-slate-200 dark:border-gray-700 bg-white dark:bg-gray-900 p-4 shadow-sm">
            <p className="mb-2 text-[10px] font-semibold uppercase tracking-wider text-slate-400 dark:text-gray-500">
              We accept
            </p>
            <div className="flex flex-wrap gap-1.5">
              {["Cash on delivery", "Bank transfer"].map(
                (m) => (
                  <span
                    key={m}
                    className="rounded-md border border-slate-200 dark:border-gray-700 bg-slate-50 dark:bg-gray-800 px-2 py-1 text-[10px] font-medium text-slate-600 dark:text-gray-300"
                  >
                    {m}
                  </span>
                )
              )}
            </div>
          </div>
        </aside>
      </main>
    </div>
  );
}
