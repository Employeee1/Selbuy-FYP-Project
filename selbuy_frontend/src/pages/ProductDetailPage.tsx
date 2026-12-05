import "../layout/storeSkin.css";
import { displayCondition } from "../lib/condition";
import { useEffect, useState, useMemo } from "react";
import type { FormEvent } from "react";
import { useParams, useNavigate, Link } from "react-router-dom";
import { useCart } from "../context/CartContext";
import { API_BASE } from "../lib/api";
import {
  getRecommendationHeaders,
  trackRecommendationSignal,
} from "../lib/recommendationSignals";
import {
  ArrowLeft,
  ShoppingCart,
  Plus,
  MapPin,
  Store,
  Star,
  Package,
  Heart,
  Share2,
  ShieldCheck,
  Truck,
  Loader2,
  Gavel,
  Check,
  X,
} from "lucide-react";


const FALLBACK =
  "https://images.unsplash.com/photo-1441986300917-64674bd600d8?w=800&q=80";

function formatPrice(n: number | string | undefined) {
  return `Rs. ${Number(n || 0).toLocaleString("en-PK")}`;
}

export default function ProductDetailPage() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();

  const { addToCart } = useCart();

  const [product, setProduct] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [adding, setAdding] = useState(false);
  const [bidAmount, setBidAmount] = useState("");
  const [bidding, setBidding] = useState(false);
  const [imgIdx, setImgIdx] = useState(0);
  const [message, setMessage] = useState("");
  const [messageType, setMessageType] = useState<"success" | "error">("success");
  const [inWishlist, setInWishlist] = useState(false);
  const [imgError, setImgError] = useState<Record<number, boolean>>({});

  /* ====================== FETCH PRODUCT ====================== */
  useEffect(() => {
    if (!id) return;
    let mounted = true;
    setLoading(true);

    fetch(`${API_BASE}/products/${id}`)
      .then((res) => res.json())
      .then((json) => {
        if (!mounted) return;
        const loadedProduct = json.success && json.data ? json.data : json.success && json.product ? json.product : json.id ? json : null;
        setProduct(loadedProduct);
        if (loadedProduct?.id) void trackRecommendationSignal("view", String(loadedProduct.id));
      })
      .catch(() => mounted && setProduct(null))
      .finally(() => mounted && setLoading(false));

    return () => {
      mounted = false;
    };
  }, [id]);

  // Persist time actually spent on the product page. Activity metadata already
  // exists in user_activities, so this does not need a database migration.
  useEffect(() => {
    if (!product?.id) return;
    const productId = String(product.id);
    let visibleSince = document.visibilityState === "visible" ? Date.now() : 0;
    let elapsedMs = 0;
    let sent = false;
    const flush = () => {
      if (sent) return;
      if (visibleSince) elapsedMs += Date.now() - visibleSince;
      visibleSince = 0;
      const seconds = Math.min(3600, Math.floor(elapsedMs / 1000));
      if (seconds < 1) return;
      sent = true;
      const headers = { "Content-Type": "application/json", ...getRecommendationHeaders() };
      void fetch(`${API_BASE}/activities`, {
        method: "POST", credentials: "include", keepalive: true, headers,
        body: JSON.stringify({ type: "dwell", productId, metadata: { duration_seconds: seconds } }),
      }).catch((error) => console.warn("Product dwell time was not saved:", error));
    };
    const onVisibility = () => {
      if (document.visibilityState === "hidden") {
        if (visibleSince) elapsedMs += Date.now() - visibleSince;
        visibleSince = 0;
      } else if (!visibleSince) visibleSince = Date.now();
    };
    document.addEventListener("visibilitychange", onVisibility);
    window.addEventListener("pagehide", flush);
    return () => {
      document.removeEventListener("visibilitychange", onVisibility);
      window.removeEventListener("pagehide", flush);
      flush();
    };
  }, [product?.id]);

  /* ====================== IMAGE RESET ====================== */
  useEffect(() => {
    setImgIdx(0);
    setImgError({});
  }, [id]);

  useEffect(() => {
    if (!id) return;
    let mounted = true;
    fetch(`${API_BASE}/wishlist`, { headers: getRecommendationHeaders(), credentials: "include" })
      .then(async (response) => {
        const result = await response.json();
        if (!response.ok || !result.success) {
          throw new Error(result.message || "Unable to load wishlist");
        }
        const items = result.data || result.items || [];
        if (mounted) {
          setInWishlist(
            items.some(
              (item: any) =>
                String(item.id || item.product_id) === String(id)
            )
          );
        }
      })
      .catch((error) => {
        console.warn("Product wishlist state could not be loaded:", error);
      });
    return () => {
      mounted = false;
    };
  }, [id]);

  const showMessage = (text: string, type: "success" | "error" = "success") => {
    setMessage(text);
    setMessageType(type);
    setTimeout(() => setMessage(""), 3500);
  };

  /* ====================== ADD TO CART ====================== */
  const handleAddToCart = async () => {
    if (!product || !addToCart) {
      showMessage("Cart is not available. Please refresh.", "error");
      return;
    }
    setAdding(true);
    try {
      const result = await addToCart(product, 1);
      if (result?.ok) {
        showMessage("Added to cart successfully!", "success");
      } else {
        showMessage(result?.message || "Failed to add to cart", "error");
      }
    } catch {
      showMessage("Something went wrong", "error");
    } finally {
      setAdding(false);
    }
  };

  /* ====================== BUY NOW ====================== */
  const handleBuyNow = async () => {
    if (!product) {
      showMessage("Cart is not available. Please refresh.", "error");
      return;
    }
    navigate(`/checkout?mode=buy-now&productId=${encodeURIComponent(product.id)}`);
  };

  const handlePlaceBid = async (event: FormEvent) => {
    event.preventDefault();
    if (!product?.id) return;
    const token = localStorage.getItem("token");
    if (!token) {
      navigate(`/signin?next=${encodeURIComponent(window.location.pathname)}`);
      return;
    }
    const amount = Number(bidAmount);
    if (!Number.isFinite(amount) || amount <= Number(product.price)) {
      showMessage(`Your bid must exceed ${formatPrice(product.price)}`, "error");
      return;
    }
    setBidding(true);
    try {
      const response = await fetch(`${API_BASE}/bids`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify({ product_id: product.id, bid_amount: amount }),
      });
      const result = await response.json();
      if (!response.ok || !result.success) throw new Error(result.message || "Unable to place bid");
      setBidAmount("");
      showMessage("Your bid has been placed", "success");
    } catch (error) {
      showMessage(error instanceof Error ? error.message : "Unable to place bid", "error");
    } finally {
      setBidding(false);
    }
  };

  /* ====================== WISHLIST ====================== */
  const toggleWishlist = async () => {
    if (!product?.id) return;
    try {
      const response = await fetch(
        inWishlist
          ? `${API_BASE}/wishlist/${product.id}`
          : `${API_BASE}/wishlist`,
        {
          method: inWishlist ? "DELETE" : "POST",
          credentials: "include",
          headers: {
            ...getRecommendationHeaders(),
            ...(!inWishlist ? { "Content-Type": "application/json" } : {}),
          },
          ...(!inWishlist
            ? { body: JSON.stringify({ productId: product.id }) }
            : {}),
        }
      );
      const result = await response.json();
      if (!response.ok || !result.success) {
        throw new Error(result.message || "Unable to update wishlist");
      }
      setInWishlist(!inWishlist);
      if (!inWishlist) {
        void trackRecommendationSignal("wishlist", String(product.id));
      } else {
        window.dispatchEvent(new Event("selbuy:recommendation-refresh"));
      }
      showMessage(
        inWishlist ? "Removed from wishlist" : "Added to wishlist",
        "success"
      );
    } catch (error) {
      showMessage(
        error instanceof Error ? error.message : "Unable to update wishlist",
        "error"
      );
    }
  };

  /* ====================== SHARE ====================== */
  const handleShare = async () => {
    const shareData = {
      title: product?.title || "Product",
      text: product?.description || "",
      url: window.location.href,
    };
    try {
      if (navigator.share) {
        await navigator.share(shareData);
      } else {
        await navigator.clipboard.writeText(window.location.href);
        showMessage("Link copied to clipboard", "success");
      }
    } catch {
      // user cancelled
    }
  };

  /* ====================== DERIVED ====================== */
  const images = useMemo(() => {
    if (product?.images?.length) return product.images;
    return [FALLBACK];
  }, [product]);

  const discount = useMemo(() => {
    if (
      product?.old_price &&
      Number(product.old_price) > Number(product.price)
    ) {
      return Math.round(
        ((Number(product.old_price) - Number(product.price)) /
          Number(product.old_price)) *
          100
      );
    }
    return 0;
  }, [product]);

  /* ====================== LOADING ====================== */
  if (loading) {
    return (
      <div className="store-skin min-h-screen flex items-center justify-center bg-white dark:bg-gray-950">
        <div className="flex flex-col items-center gap-3">
          <Loader2 className="w-10 h-10 animate-spin text-brand-500" />
          <p className="text-sm text-gray-500 dark:text-gray-400">
            Loading product...
          </p>
        </div>
      </div>
    );
  }

  /* ====================== NOT FOUND ====================== */
  if (!product) {
    return (
      <div className="store-skin min-h-screen flex flex-col items-center justify-center bg-white dark:bg-gray-950 gap-4 px-4">
        <div className="w-20 h-20 rounded-full bg-gray-100 dark:bg-gray-800 flex items-center justify-center">
          <Package size={36} className="text-gray-400" />
        </div>
        <h2 className="text-xl font-semibold text-gray-800 dark:text-white">
          Product not found
        </h2>
        <p className="text-sm text-gray-500 dark:text-gray-400 text-center max-w-sm">
          The product you're looking for doesn't exist or has been removed.
        </p>
        <Link
          to="/"
          className="mt-2 px-5 py-2.5 rounded-xl bg-brand-500 text-white text-sm font-medium hover:bg-brand-600 transition"
        >
          Back to Marketplace
        </Link>
      </div>
    );
  }

  /* ====================== RENDER ====================== */
  return (
    <div className="store-skin min-h-screen bg-white dark:bg-gray-950">
      {/* ========== STICKY HEADER ========== */}
      <header className="sticky top-0 z-20 bg-white/80 dark:bg-gray-900/80 backdrop-blur-md border-b border-gray-200 dark:border-gray-800">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 h-14 flex items-center gap-3">
          <button
            onClick={() => navigate(-1)}
            className="flex items-center gap-1.5 text-sm text-gray-600 dark:text-gray-300 hover:text-gray-900 dark:hover:text-white transition"
          >
            <ArrowLeft size={18} />
            <span className="hidden sm:inline">Back</span>
          </button>
          <div className="h-4 w-px bg-gray-200 dark:bg-gray-700" />
          <h1 className="text-sm font-medium text-gray-800 dark:text-white truncate flex-1">
            {product.title}
          </h1>
        </div>
      </header>

      <main className="max-w-6xl mx-auto px-4 sm:px-6 py-6 sm:py-10">
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-8 lg:gap-12">
          {/* ========== LEFT: IMAGES ========== */}
          <div className="space-y-4">
            <div className="relative aspect-square rounded-2xl overflow-hidden bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-800 shadow-sm">
              <img
                src={imgError[imgIdx] ? FALLBACK : images[imgIdx]}
                alt={product.title}
                className="w-full h-full object-cover"
                onError={() =>
                  setImgError((prev) => ({ ...prev, [imgIdx]: true }))
                }
              />

              {discount > 0 && (
                <span className="absolute top-4 left-4 px-3 py-1 rounded-lg bg-orange-500 text-white text-xs font-bold shadow">
                  -{discount}% OFF
                </span>
              )}

              {product.condition && (
                <span className="absolute top-4 right-4 px-3 py-1 rounded-lg bg-black/60 text-white text-xs font-medium backdrop-blur-sm">
                  {displayCondition(product.condition)}
                </span>
              )}
            </div>

            {images.length > 1 && (
              <div className="flex gap-3 overflow-x-auto pb-1">
                {images.map((src: string, i: number) => (
                  <button
                    key={i}
                    onClick={() => setImgIdx(i)}
                    className={`relative w-20 h-20 rounded-xl overflow-hidden flex-shrink-0 border-2 transition ${
                      i === imgIdx
                        ? "border-brand-500 ring-2 ring-brand-500/30"
                        : "border-gray-200 dark:border-gray-700 hover:border-gray-300"
                    }`}
                  >
                    <img
                      src={imgError[i] ? FALLBACK : src}
                      alt=""
                      className="w-full h-full object-cover"
                      onError={() =>
                        setImgError((prev) => ({ ...prev, [i]: true }))
                      }
                    />
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* ========== RIGHT: INFO ========== */}
          <div className="flex flex-col">
            {/* Category + Rating */}
            <div className="flex items-center justify-between mb-2">
              <p className="text-sm text-gray-500 dark:text-gray-400">
                {product.category || "Product"}
              </p>

              {/* ✅ Rating — sirf tab dikhao jab value ho, warna "No ratings yet" */}
              {product.rating != null && Number(product.rating) > 0 ? (
                <div className="flex items-center gap-1">
                  <Star
                    size={15}
                    className="text-amber-400 fill-amber-400"
                  />
                  <span className="text-sm font-medium text-gray-700 dark:text-gray-300">
                    {Number(product.rating).toFixed(1)}
                  </span>
                  {product.reviews_count != null && (
                    <span className="text-xs text-gray-400 ml-1">
                      ({product.reviews_count})
                    </span>
                  )}
                </div>
              ) : (
                <span className="text-xs text-gray-400 flex items-center gap-1">
                  <Star size={13} className="text-gray-300" />
                  No ratings yet
                </span>
              )}
            </div>

            {/* Title */}
            <h1 className="text-2xl sm:text-3xl font-bold text-gray-900 dark:text-white leading-tight mb-4">
              {product.title}
            </h1>

            {/* Price */}
            <div className="flex items-end gap-3 mb-5 flex-wrap">
              <span className="text-3xl font-extrabold text-brand-600 dark:text-brand-400">
                {formatPrice(product.price)}
              </span>
              {product.old_price &&
                Number(product.old_price) > Number(product.price) && (
                  <span className="text-lg text-gray-400 line-through mb-0.5">
                    {formatPrice(product.old_price)}
                  </span>
                )}
              {discount > 0 && (
                <span className="mb-1 text-xs font-bold px-2 py-0.5 rounded-md bg-emerald-100 text-emerald-700 dark:bg-emerald-900/30 dark:text-emerald-400">
                  Save {discount}%
                </span>
              )}
            </div>

            {/* Meta */}
            <div className="flex flex-wrap gap-4 text-sm text-gray-500 dark:text-gray-400 mb-6">
              <span className="flex items-center gap-1.5">
                <MapPin size={15} className="text-brand-500" />
                {product.location || "Pakistan"}
              </span>
              <span className="flex items-center gap-1.5">
                <Store size={15} />
                {product.seller?.name || product.seller_name || "Seller"}
              </span>
              {product.stock != null && (
                <span
                  className={`flex items-center gap-1.5 ${
                    Number(product.stock) > 0
                      ? "text-emerald-600 dark:text-emerald-400"
                      : "text-rose-500"
                  }`}
                >
                  <Check size={14} />
                  {Number(product.stock) > 0
                    ? `In stock (${product.stock})`
                    : "Out of stock"}
                </span>
              )}
            </div>

            {/* Description */}
            {product.description && (
              <div className="mb-6">
                <h3 className="text-sm font-semibold text-gray-800 dark:text-gray-200 mb-2">
                  Description
                </h3>
                <p className="text-sm text-gray-600 dark:text-gray-300 leading-relaxed whitespace-pre-line">
                  {product.description}
                </p>
              </div>
            )}

            {/* Trust badges */}
            <div className="grid grid-cols-2 gap-3 mb-6">
              <div className="flex items-center gap-2 px-3 py-2.5 rounded-xl bg-gray-100 dark:bg-gray-800/80 text-sm text-gray-600 dark:text-gray-300">
                <ShieldCheck size={16} className="text-emerald-500 flex-shrink-0" />
                Secure Payment
              </div>
              <div className="flex items-center gap-2 px-3 py-2.5 rounded-xl bg-gray-100 dark:bg-gray-800/80 text-sm text-gray-600 dark:text-gray-300">
                <Truck size={16} className="text-blue-500 flex-shrink-0" />
                Fast Delivery
              </div>
            </div>

            {/* Message */}
            {message && (
              <div
                className={`mb-4 px-4 py-2.5 rounded-xl text-sm font-medium flex items-center gap-2 ${
                  messageType === "success"
                    ? "bg-emerald-50 text-emerald-700 dark:bg-emerald-900/30 dark:text-emerald-400"
                    : "bg-red-50 text-red-600 dark:bg-red-900/30 dark:text-red-400"
                }`}
              >
                {messageType === "success" ? (
                  <Check size={16} />
                ) : (
                  <X size={16} />
                )}
                {message}
              </div>
            )}

            {/* Actions */}
            <div className="mt-auto space-y-3 pt-2">
              {product.is_auction ? (
                <form onSubmit={handlePlaceBid} className="space-y-3">
                  <label className="block text-sm font-medium text-gray-700 dark:text-gray-300" htmlFor="product-bid-amount">
                    Place a bid (starting price {formatPrice(product.price)})
                  </label>
                  <input
                    id="product-bid-amount"
                    type="number"
                    min={Number(product.price) + 0.01}
                    step="0.01"
                    required
                    value={bidAmount}
                    onChange={(event) => setBidAmount(event.target.value)}
                    className="h-11 w-full rounded-xl border border-gray-200 bg-white px-3 text-sm dark:border-gray-700 dark:bg-gray-800 dark:text-white"
                    placeholder="Enter your bid"
                  />
                  <button type="submit" disabled={bidding} className="w-full flex items-center justify-center gap-2 h-12 rounded-xl bg-brand-500 text-white font-semibold disabled:opacity-60">
                    {bidding ? <Loader2 size={18} className="animate-spin" /> : <Gavel size={18} />}
                    {bidding ? "Placing bid…" : "Place Bid"}
                  </button>
                </form>
              ) : (
                <>
                  <button
                    onClick={handleBuyNow}
                    disabled={adding || (product.stock != null && Number(product.stock) < 1)}
                    className="w-full flex items-center justify-center gap-2.5 h-12 rounded-xl bg-brand-500 hover:bg-brand-600 active:scale-[0.98] text-white font-semibold text-[15px] shadow-lg shadow-brand-500/25 transition disabled:opacity-60 disabled:cursor-not-allowed"
                  >
                    {adding ? <Loader2 size={18} className="animate-spin" /> : <ShoppingCart size={18} />}
                    {adding ? "Processing..." : product.stock != null && Number(product.stock) < 1 ? "Out of Stock" : "Buy Now"}
                  </button>
                  <button
                    onClick={handleAddToCart}
                    disabled={adding || (product.stock != null && Number(product.stock) < 1)}
                    className="w-full flex items-center justify-center gap-2.5 h-12 rounded-xl border-2 border-brand-500 text-brand-600 dark:text-brand-400 font-semibold text-[15px] hover:bg-brand-50 dark:hover:bg-brand-900/20 active:scale-[0.98] transition disabled:opacity-60"
                  >
                    <Plus size={18} /> Add to Cart
                  </button>
                </>
              )}

              <div className="flex gap-3 pt-1">
                <button
                  onClick={toggleWishlist}
                  className={`flex-1 flex items-center justify-center gap-2 h-10 rounded-xl border text-sm transition ${
                    inWishlist
                      ? "border-rose-300 bg-rose-50 text-rose-600 dark:border-rose-900/40 dark:bg-rose-900/20 dark:text-rose-400"
                      : "border-gray-200 dark:border-gray-700 text-gray-600 dark:text-gray-300 hover:bg-gray-50 dark:hover:bg-gray-800"
                  }`}
                >
                  <Heart
                    size={16}
                    className={inWishlist ? "fill-rose-500 text-rose-500" : ""}
                  />
                  {inWishlist ? "Wishlisted" : "Wishlist"}
                </button>
                <button
                  onClick={handleShare}
                  className="flex-1 flex items-center justify-center gap-2 h-10 rounded-xl border border-gray-200 dark:border-gray-700 text-sm text-gray-600 dark:text-gray-300 hover:bg-gray-50 dark:hover:bg-gray-800 transition"
                >
                  <Share2 size={16} />
                  Share
                </button>
              </div>
            </div>
          </div>
        </div>
      </main>
    </div>
  );
}
