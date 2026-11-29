import "../layout/storeSkin.css";
import { useEffect, useState } from "react";
import { appNavigate } from "../lib/navigation";
import { useNavigate, Link, useSearchParams } from "react-router-dom";
import {
  ArrowLeft,
  Check,
  CheckCircle,
  Copy,
  ChevronRight,
  CreditCard,
  LoaderCircle,
  MapPin,
  PackageCheck,
  Phone,
  ShieldCheck,
  ShoppingBag,
  Truck,
} from "lucide-react";
import { motion } from "framer-motion";
import { useCart } from "../context/CartContext";
import { ThemeToggleButton } from "../components/common/ThemeToggleButton";
import { API_BASE } from "../lib/api";

function formatPrice(n: number | string | null | undefined) {
  return `Rs. ${Number(n || 0).toLocaleString("en-PK")}`;
}

function getToken() {
  return localStorage.getItem("token") || "";
}

type PlacedOrderItem = { title?: string; product_name?: string; image?: string; quantity?: number; price?: number | string };
type PlacedOrder = {
  id: string;
  status?: string;
  payment_status?: string;
  payment_method?: string;
  total_amount?: number | string;
  shipping_address?: string;
  shipping_city?: string;
  shipping_phone?: string;
  items?: PlacedOrderItem[];
};

const PAYMENT_LABEL: Record<string, string> = { cod: "Cash on delivery", bank_transfer: "Bank transfer" };
const titleCase = (v?: string) => (v ? v.charAt(0).toUpperCase() + v.slice(1).replace(/_/g, " ") : "");

type CheckoutProduct = {
  id: string;
  title?: string;
  price?: number | string;
  images?: string[];
  is_auction?: boolean;
  status?: string;
  stock?: number;
};

export default function CheckoutPage() {
  const { cart, totalPrice, totalItems, fetchCart } = useCart();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const buyNowProductId = searchParams.get("mode") === "buy-now" ? searchParams.get("productId") : null;
  const [buyNowProduct, setBuyNowProduct] = useState<CheckoutProduct | null>(null);
  const [buyNowLoading, setBuyNowLoading] = useState(Boolean(buyNowProductId));
  const [address, setAddress] = useState("");
  const [phone, setPhone] = useState("");
  const [city, setCity] = useState("");
  const [paymentMethod, setPaymentMethod] = useState<"cod" | "bank_transfer">("cod");
  const [loading, setLoading] = useState(false);
  const [done, setDone] = useState(false);
  const [placedOrder, setPlacedOrder] = useState<PlacedOrder | null>(null);
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!buyNowProductId) {
      setBuyNowProduct(null);
      setBuyNowLoading(false);
      return;
    }
    let cancelled = false;
    setBuyNowLoading(true);
    fetch(`${API_BASE}/products/${buyNowProductId}`)
      .then(async (response) => {
        const result = await response.json();
        if (!response.ok || !result.success || !result.data) {
          throw new Error(result.message || "Product is unavailable");
        }
        if (result.data.is_auction || result.data.status !== "active" || Number(result.data.stock ?? 1) < 1) {
          throw new Error("This product is no longer available for Buy Now");
        }
        if (!cancelled) setBuyNowProduct(result.data);
      })
      .catch((loadError) => {
        if (!cancelled) setError(loadError instanceof Error ? loadError.message : "Unable to load product");
      })
      .finally(() => { if (!cancelled) setBuyNowLoading(false); });
    return () => { cancelled = true; };
  }, [buyNowProductId]);

  const checkoutTotal = buyNowProduct ? Number(buyNowProduct.price || 0) : totalPrice;
  const checkoutCount = buyNowProduct ? 1 : totalItems;

  const placeOrder = async () => {
    if (address.trim().length < 8) {
      setError("Please enter your full delivery address (house, street, area).");
      return;
    }
    if (address.trim().length > 500) {
      setError("Address must be 500 characters or fewer.");
      return;
    }
    const phoneDigits = phone.replace(/\D/g, "");
    const validPhone =
      /^[+\d().\-\s]+$/.test(phone.trim()) &&
      (/^03\d{9}$/.test(phoneDigits) || /^923\d{9}$/.test(phoneDigits) ||
        (phone.trim().startsWith("+") && phoneDigits.length >= 10 && phoneDigits.length <= 15));
    if (!validPhone) {
      setError("Enter a valid phone number, e.g. 03001234567 or +923001234567.");
      return;
    }
    if (city.trim().length > 80) {
      setError("City must be 80 characters or fewer.");
      return;
    }
    const token = getToken();
    if (!token) {
      appNavigate("/signin");
      return;
    }
    setLoading(true);
    setError("");
    try {
      const res = await fetch(`${API_BASE}/orders`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          shipping_address: address.trim(),
          phone: phone.trim(),
          shipping_city: city.trim(),
          payment_method: paymentMethod,
          ...(buyNowProductId ? { buy_now_product_id: buyNowProductId } : {}),
        }),
      });
      const json = await res.json();
      if (json.success) {
        // Keep a copy of what was bought for the confirmation page (the cart is emptied next).
        const orderedItems: PlacedOrderItem[] = buyNowProduct
          ? [{ title: buyNowProduct.title, image: buyNowProduct.images?.[0], quantity: 1, price: buyNowProduct.price }]
          : cart.map((item) => ({
              title: item.title,
              image: item.images?.[0],
              quantity: item.quantity ?? item.qty ?? 1,
              price: item.price ?? item.product?.price,
            }));
        const order: Partial<PlacedOrder> = json.order || json.data || {};
        setPlacedOrder({
          id: String(order.id || ""),
          status: order.status || "pending",
          payment_status: order.payment_status || "pending",
          payment_method: order.payment_method || paymentMethod,
          total_amount: order.total_amount ?? checkoutTotal,
          shipping_address: order.shipping_address || address.trim(),
          shipping_city: order.shipping_city || city.trim(),
          shipping_phone: order.shipping_phone || phone.trim(),
          items: order.items && order.items.length ? order.items : orderedItems,
        });
        await fetchCart();
        if (buyNowProductId) sessionStorage.removeItem("selbuy_buy_now");
        setDone(true);
      } else {
        setError(json.message || "Order failed");
      }
    } catch {
      setError("Network error. Backend check karein.");
    } finally {
      setLoading(false);
    }
  };

  const fieldClassName =
    "w-full rounded-xl border border-slate-200 dark:border-gray-700 bg-slate-50/70 dark:bg-gray-800/70 px-4 py-3 text-sm text-slate-800 dark:text-gray-100 outline-none transition placeholder:text-slate-400 focus:border-indigo-400 focus:bg-white dark:focus:bg-gray-800 focus:ring-4 focus:ring-indigo-100 dark:focus:ring-indigo-500/30";

  if (done) {
    const order = placedOrder;
    const rows: { label: string; value: React.ReactNode }[] = [
      { label: "Order status", value: <span className="text-base font-bold text-slate-900 dark:text-white">{titleCase(order?.status) || "Pending"}</span> },
      {
        label: "Payment",
        value: `${PAYMENT_LABEL[order?.payment_method || ""] || titleCase(order?.payment_method)} · ${titleCase(order?.payment_status) || "Pending"}`,
      },
      { label: "Total", value: <span className="text-base font-bold text-indigo-600 dark:text-indigo-400">{formatPrice(order?.total_amount)}</span> },
      {
        label: "Delivery address",
        value: (
          <div className="space-y-1">
            {String(order?.shipping_address || "")
              .split(/\n+/)
              .filter(Boolean)
              .map((line, i) => <div key={i}>{line}</div>)}
            {order?.shipping_city && <div>City: {order.shipping_city}</div>}
            {order?.shipping_phone && <div>Phone: {order.shipping_phone}</div>}
          </div>
        ),
      },
    ];
    const copyOrderId = async () => {
      if (!order?.id) return;
      try {
        await navigator.clipboard.writeText(order.id);
        setCopied(true);
        window.setTimeout(() => setCopied(false), 1500);
      } catch {
        /* clipboard not available */
      }
    };

    return (
      <main className="store-skin flex min-h-screen items-center justify-center bg-white dark:bg-gradient-to-br dark:from-gray-950 dark:via-gray-950 dark:to-gray-900 px-4 py-10">
        <motion.section
          initial={{ opacity: 0, y: 20, scale: 0.97 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          className="w-full max-w-2xl overflow-hidden rounded-3xl border border-slate-100 dark:border-gray-800 bg-white dark:bg-gray-900 shadow-2xl shadow-indigo-100 dark:shadow-none"
        >
          {/* Header */}
          <div className="bg-gradient-to-br from-emerald-50 dark:from-gray-950 via-white dark:via-gray-950 to-indigo-50 dark:to-gray-900 px-6 pb-8 pt-10 text-center sm:px-10">
            <motion.div
              initial={{ scale: 0.6, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              transition={{ type: "spring", stiffness: 260, damping: 16, delay: 0.1 }}
              className="mx-auto mb-5 grid h-16 w-16 place-items-center rounded-full bg-emerald-100 dark:bg-emerald-500/20 text-emerald-600 dark:text-emerald-400 ring-8 ring-emerald-50 dark:ring-emerald-500/20"
            >
              <CheckCircle size={36} strokeWidth={1.8} />
            </motion.div>
            <p className="mb-2 text-[11px] font-bold uppercase tracking-[0.22em] text-emerald-600 dark:text-emerald-400">Order confirmed</p>
            <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-white sm:text-3xl">Your order is placed</h1>
            <p className="mx-auto mt-3 max-w-md text-sm leading-6 text-slate-500 dark:text-gray-400">
              Shukriya. Aapka order receive ho gaya hai — you can follow its progress from your orders page.
            </p>
            {order?.id && (
              <button
                type="button"
                onClick={copyOrderId}
                title="Copy order number"
                className="mx-auto mt-5 inline-flex max-w-full items-center gap-2 rounded-xl border border-slate-200 dark:border-gray-700 bg-white dark:bg-gray-900 px-4 py-2.5 text-xs shadow-sm transition hover:border-indigo-200 dark:hover:border-indigo-500/50"
              >
                <span className="font-semibold uppercase tracking-wider text-slate-400 dark:text-gray-500">Order number</span>
                <span className="truncate font-mono font-semibold text-slate-800 dark:text-gray-100">{order.id}</span>
                {copied ? <Check size={14} className="text-emerald-600" /> : <Copy size={14} className="text-slate-400 dark:text-gray-500" />}
              </button>
            )}
          </div>

          <div className="space-y-4 px-5 py-6 sm:px-8">
            {/* Details table */}
            <div className="overflow-hidden rounded-2xl border border-slate-200 dark:border-gray-700">
              {rows.map((row, i) => (
                <div key={row.label} className={`grid grid-cols-2 ${i > 0 ? "border-t border-slate-200 dark:border-gray-700" : ""}`}>
                  <div className="border-r border-slate-200 dark:border-gray-700 px-4 py-3.5 text-xs text-slate-500 dark:text-gray-400">{row.label}</div>
                  <div className="px-4 py-3.5 text-right text-sm font-medium text-slate-800 dark:text-gray-100">{row.value}</div>
                </div>
              ))}
            </div>

            {/* Items */}
            {(order?.items || []).length > 0 && (
              <div className="divide-y divide-slate-200 dark:divide-gray-800 rounded-2xl border border-slate-200 dark:border-gray-700">
                {(order?.items || []).map((item, i) => (
                  <div key={i} className="flex items-center gap-3 px-4 py-3.5">
                    {item.image && (
                      <img src={item.image} alt="" className="h-11 w-11 flex-shrink-0 rounded-lg object-cover" />
                    )}
                    <div className="min-w-0 flex-1">
                      <div className="truncate text-sm font-semibold text-slate-800 dark:text-gray-100">{item.title || item.product_name || "Product"}</div>
                      <div className="text-xs text-slate-500 dark:text-gray-400">Qty {item.quantity || 1}</div>
                    </div>
                    <div className="text-sm font-semibold text-slate-800 dark:text-gray-100">
                      {formatPrice(Number(item.price || 0) * Number(item.quantity || 1))}
                    </div>
                  </div>
                ))}
              </div>
            )}

            {/* Actions */}
            <div className="flex flex-col justify-center gap-3 pt-2 sm:flex-row">
              <Link
                to="/buyer/orders"
                className="inline-flex items-center justify-center gap-2 rounded-xl bg-indigo-600 px-6 py-3 text-sm font-semibold text-white shadow-lg shadow-indigo-200 dark:shadow-none transition hover:-translate-y-0.5 hover:bg-indigo-700"
              >
                Track my order <ChevronRight size={16} />
              </Link>
              <Link
                to="/welcome"
                className="inline-flex items-center justify-center rounded-xl border border-slate-200 dark:border-gray-700 px-6 py-3 text-sm font-semibold text-slate-600 dark:text-gray-300 transition hover:bg-slate-50 dark:hover:bg-gray-800"
              >
                Continue shopping
              </Link>
            </div>
          </div>
        </motion.section>
      </main>
    );
  }

  if (buyNowProductId && buyNowLoading) {
    return (
      <div className="flex min-h-[70vh] items-center justify-center bg-slate-50 dark:bg-gray-800 text-sm text-slate-500 dark:text-gray-400">
        <LoaderCircle className="mr-3 animate-spin text-indigo-600 dark:text-indigo-400" size={22} /> Loading your product...
      </div>
    );
  }

  if (buyNowProductId && !buyNowLoading && !buyNowProduct) {
    return (
      <main className="flex min-h-[70vh] items-center justify-center bg-slate-50 dark:bg-gray-800 px-5">
        <section className="max-w-md rounded-3xl border border-rose-100 dark:border-rose-500/30 bg-white dark:bg-gray-900 p-8 text-center shadow-xl shadow-rose-100/50 dark:shadow-none">
          <PackageCheck className="mx-auto mb-4 text-rose-500" size={38} />
          <p role="alert" className="text-sm font-medium text-slate-700 dark:text-gray-200">{error || "This product is unavailable."}</p>
          <Link to="/welcome" className="mt-5 inline-flex rounded-xl bg-indigo-600 px-5 py-3 text-sm font-semibold text-white">Back to marketplace</Link>
        </section>
      </main>
    );
  }

  if (!buyNowProductId && cart.length === 0) {
    return (
      <main className="store-skin flex min-h-screen items-center justify-center bg-white dark:bg-gradient-to-br dark:from-gray-950 dark:via-gray-950 dark:to-gray-900 px-5">
        <section className="max-w-md rounded-3xl border border-slate-100 dark:border-gray-800 bg-white dark:bg-gray-900 p-8 text-center shadow-xl shadow-slate-200/50 dark:shadow-none">
          <div className="mx-auto mb-5 grid h-16 w-16 place-items-center rounded-2xl bg-indigo-50 dark:bg-indigo-500/10 text-indigo-500"><ShoppingBag size={30} /></div>
          <h1 className="text-xl font-bold text-slate-900 dark:text-white">Your cart is empty</h1>
          <p className="mt-2 text-sm text-slate-500 dark:text-gray-400">Add something you love and it will be ready here at checkout.</p>
          <Link to="/welcome" className="mt-6 inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-5 py-3 text-sm font-semibold text-white shadow-lg shadow-indigo-200 dark:shadow-none">
            Explore products <ChevronRight size={16} />
          </Link>
        </section>
      </main>
    );
  }

  return (
    <div className="store-skin min-h-screen bg-white dark:bg-gradient-to-br dark:from-gray-950 dark:via-gray-950 dark:to-gray-900 text-slate-900 dark:text-white">
      <header className="sticky top-0 z-30 border-b border-slate-200/80 dark:border-gray-700 bg-white/85 dark:bg-gray-900/85 backdrop-blur-xl">
        <div className="mx-auto flex max-w-7xl items-center justify-between px-4 py-4 sm:px-6 lg:px-8">
          <button onClick={() => (window.history.length > 1 ? navigate(-1) : navigate("/welcome"))} className="inline-flex items-center gap-2 rounded-xl px-3 py-2 text-sm font-semibold text-slate-500 dark:text-gray-400 transition hover:bg-slate-100 dark:hover:bg-gray-800 hover:text-slate-800 dark:hover:text-white">
            <ArrowLeft size={17} /> Back to cart
          </button>
          <div className="flex items-center gap-2 text-sm font-bold text-slate-800 dark:text-gray-100">
            <span className="grid h-9 w-9 place-items-center rounded-xl bg-indigo-600 text-white shadow-md shadow-indigo-200 dark:shadow-none"><ShoppingBag size={17} /></span>
            Secure checkout
          </div>
          <div className="flex items-center gap-3">
            <span className="hidden items-center gap-1.5 text-xs font-medium text-emerald-700 dark:text-emerald-300 sm:flex"><ShieldCheck size={16} /> Protected order</span>
            <ThemeToggleButton className="grid h-9 w-9 place-items-center rounded-xl text-slate-500 transition hover:bg-slate-100 hover:text-slate-800 dark:text-gray-400 dark:hover:bg-gray-800 dark:hover:text-white" />
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-7xl px-4 py-8 sm:px-6 sm:py-10 lg:px-8">
        <motion.div initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.4 }}>
          <div className="mb-8">
            <div className="mb-3 inline-flex items-center gap-2 rounded-full border border-indigo-100 dark:border-indigo-500/30 bg-white/80 dark:bg-gray-900/80 px-3 py-1.5 text-[11px] font-bold uppercase tracking-[0.16em] text-indigo-600 dark:text-indigo-400 shadow-sm">
              <span className="h-1.5 w-1.5 rounded-full bg-indigo-500" /> Step 1 of 1 · Order details
            </div>
            <h1 className="text-3xl font-bold tracking-tight text-slate-950 dark:text-white sm:text-4xl">Checkout</h1>
            <p className="mt-2 text-sm text-slate-500 dark:text-gray-400">Confirm your delivery details and choose how you’d like to pay.</p>
          </div>

          <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_390px] lg:gap-8">
            <div className="space-y-5">
              <section className="rounded-3xl border border-slate-200/80 dark:border-gray-700 bg-white dark:bg-gray-900 p-5 shadow-sm shadow-slate-200/50 dark:shadow-none sm:p-7">
                <div className="mb-6 flex items-start gap-3">
                  <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-indigo-50 dark:bg-indigo-500/10 text-indigo-600 dark:text-indigo-400"><MapPin size={19} /></span>
                  <div>
                    <h2 className="text-base font-bold text-slate-900 dark:text-white">Delivery information</h2>
                    <p className="mt-1 text-xs text-slate-500 dark:text-gray-400">Where should your order be delivered?</p>
                  </div>
                </div>

                <div className="space-y-5">
                  <div>
                    <label htmlFor="checkout-address" className="mb-2 block text-xs font-semibold text-slate-700 dark:text-gray-200">Street address</label>
                    <textarea id="checkout-address" value={address} onChange={(e) => setAddress(e.target.value)} rows={3} placeholder="House, street, area and nearby landmark" className={`${fieldClassName} min-h-28 resize-y`} />
                  </div>
                  <div className="grid gap-4 sm:grid-cols-2">
                    <div>
                      <label htmlFor="checkout-city" className="mb-2 block text-xs font-semibold text-slate-700 dark:text-gray-200">City</label>
                      <input id="checkout-city" value={city} onChange={(e) => setCity(e.target.value)} placeholder="e.g. Lahore" className={fieldClassName} />
                    </div>
                    <div>
                      <label htmlFor="checkout-phone" className="mb-2 block text-xs font-semibold text-slate-700 dark:text-gray-200">Phone number</label>
                      <div className="relative">
                        <Phone size={16} className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400 dark:text-gray-500" />
                        <input id="checkout-phone" type="tel" value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="03xx xxxxxxx" className={`${fieldClassName} pl-10`} />
                      </div>
                    </div>
                  </div>
                </div>
              </section>

              <section className="rounded-3xl border border-slate-200/80 dark:border-gray-700 bg-white dark:bg-gray-900 p-5 shadow-sm shadow-slate-200/50 dark:shadow-none sm:p-7">
                <div className="mb-5 flex items-start gap-3">
                  <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-violet-50 dark:bg-violet-500/10 text-violet-600 dark:text-violet-400"><CreditCard size={19} /></span>
                  <div>
                    <h2 className="text-base font-bold text-slate-900 dark:text-white">Payment method</h2>
                    <p className="mt-1 text-xs text-slate-500 dark:text-gray-400">Choose a payment option for this order.</p>
                  </div>
                </div>
                <div className="grid gap-3 sm:grid-cols-2">
                  {[
                    { id: "cod" as const, title: "Cash on delivery", detail: "Pay when your order arrives", icon: Truck },
                    { id: "bank_transfer" as const, title: "Bank transfer", detail: "Manual payment confirmation", icon: CreditCard },
                  ].map((method) => {
                    const Icon = method.icon;
                    const selected = paymentMethod === method.id;
                    return (
                      <label key={method.id} className={`flex cursor-pointer items-start gap-3 rounded-2xl border p-4 transition ${selected ? "border-indigo-400 bg-indigo-50/60 ring-4 ring-indigo-50 dark:ring-indigo-500/20" : "border-slate-200 dark:border-gray-700 bg-white dark:bg-gray-900 hover:border-slate-300 hover:bg-slate-50/70"}`}>
                        <input type="radio" name="payment_method" value={method.id} checked={selected} onChange={() => setPaymentMethod(method.id)} className="mt-1 accent-indigo-600" />
                        <span className={`grid h-9 w-9 shrink-0 place-items-center rounded-xl ${selected ? "bg-indigo-100 text-indigo-600" : "bg-slate-100 dark:bg-gray-800 text-slate-500 dark:text-gray-400"}`}><Icon size={17} /></span>
                        <span className="min-w-0">
                          <span className="block text-sm font-semibold text-slate-800 dark:text-gray-100">{method.title}</span>
                          <span className="mt-1 block text-xs leading-5 text-slate-500 dark:text-gray-400">{method.detail}</span>
                        </span>
                      </label>
                    );
                  })}
                </div>
              </section>
            </div>

            <aside className="space-y-4 lg:sticky lg:top-24">
              <section className="overflow-hidden rounded-3xl border border-slate-200/80 dark:border-gray-700 bg-white dark:bg-gray-900 shadow-lg shadow-slate-200/50 dark:shadow-none">
                <div className="flex items-center justify-between border-b border-slate-100 dark:border-gray-800 px-5 py-4 sm:px-6">
                  <div>
                    <h2 className="text-sm font-bold text-slate-900 dark:text-white">Order summary</h2>
                    <p className="mt-1 text-xs text-slate-500 dark:text-gray-400">{checkoutCount} {checkoutCount === 1 ? "item" : "items"} in your order</p>
                  </div>
                  <span className="grid h-9 w-9 place-items-center rounded-xl bg-slate-50 dark:bg-gray-800 text-slate-500 dark:text-gray-400"><ShoppingBag size={17} /></span>
                </div>
                <div className="max-h-72 space-y-4 overflow-y-auto p-5 sm:px-6">
                  {buyNowProduct ? (
                    <div className="flex gap-3">
                      <img src={buyNowProduct.images?.[0] || ""} alt={buyNowProduct.title || "Product"} className="h-16 w-16 shrink-0 rounded-xl bg-slate-100 dark:bg-gray-800 object-cover" />
                      <div className="min-w-0 flex-1">
                        <p className="line-clamp-2 text-sm font-semibold text-slate-800 dark:text-gray-100">{buyNowProduct.title}</p>
                        <p className="mt-1 text-xs text-slate-500 dark:text-gray-400">Qty 1</p>
                      </div>
                      <span className="whitespace-nowrap text-sm font-bold text-slate-800 dark:text-gray-100">{formatPrice(buyNowProduct.price)}</span>
                    </div>
                  ) : cart.map((item) => (
                    <div key={item.cart_id || item.id} className="flex gap-3">
                      <img src={item.images?.[0] || ""} alt={item.title || "Product"} className="h-16 w-16 shrink-0 rounded-xl bg-slate-100 dark:bg-gray-800 object-cover" />
                      <div className="min-w-0 flex-1">
                        <p className="line-clamp-2 text-sm font-semibold text-slate-800 dark:text-gray-100">{item.title || "Marketplace product"}</p>
                        <p className="mt-1 text-xs text-slate-500 dark:text-gray-400">Qty {item.quantity}</p>
                      </div>
                      <span className="whitespace-nowrap text-sm font-bold text-slate-800 dark:text-gray-100">{formatPrice(Number(item.price || 0) * item.quantity)}</span>
                    </div>
                  ))}
                </div>
                <div className="space-y-3 border-t border-slate-100 dark:border-gray-800 bg-slate-50/70 dark:bg-gray-800/70 p-5 sm:px-6">
                  <div className="flex justify-between text-sm text-slate-500 dark:text-gray-400"><span>Subtotal</span><span className="font-medium text-slate-700 dark:text-gray-200">{formatPrice(checkoutTotal)}</span></div>
                  <div className="flex justify-between text-sm text-slate-500 dark:text-gray-400"><span>Delivery</span><span className="font-medium text-slate-500 dark:text-gray-400">Not added at checkout</span></div>
                  <div className="flex items-end justify-between border-t border-slate-200 dark:border-gray-700 pt-4">
                    <span className="text-sm font-bold text-slate-800 dark:text-gray-100">Order total</span>
                    <span className="text-2xl font-extrabold tracking-tight text-indigo-600 dark:text-indigo-400">{formatPrice(checkoutTotal)}</span>
                  </div>
                  <p className="text-[11px] leading-5 text-slate-400 dark:text-gray-500">Product total; taxes and delivery are not added by checkout.</p>
                </div>
                <div className="p-5 pt-1 sm:px-6 sm:pb-6">
                  {error && <p role="alert" className="mb-3 rounded-xl border border-rose-200 dark:border-rose-500/30 bg-rose-50 dark:bg-rose-500/10 px-3.5 py-3 text-xs font-medium leading-5 text-rose-700 dark:text-rose-300">{error}</p>}
                  <button onClick={placeOrder} disabled={loading} className="group flex w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-indigo-600 to-blue-600 px-5 py-3.5 text-sm font-bold text-white shadow-lg shadow-indigo-200 dark:shadow-none transition hover:-translate-y-0.5 hover:shadow-xl hover:shadow-indigo-200 disabled:cursor-wait disabled:opacity-70">
                    {loading ? <><LoaderCircle size={17} className="animate-spin" /> Placing order...</> : <>Place order <ChevronRight size={17} className="transition-transform group-hover:translate-x-0.5" /></>}
                  </button>
                  <p className="mt-3 flex items-center justify-center gap-1.5 text-[11px] text-slate-400 dark:text-gray-500"><ShieldCheck size={14} className="text-emerald-500" /> Your order details are securely submitted</p>
                </div>
              </section>
              <div className="flex items-center gap-3 rounded-2xl border border-white bg-white/80 dark:bg-gray-900/80 p-4 text-xs leading-5 text-slate-500 dark:text-gray-400 shadow-sm">
                <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-emerald-50 dark:bg-emerald-500/10 text-emerald-600 dark:text-emerald-400"><PackageCheck size={17} /></span>
                Order updates are available anytime from your buyer dashboard.
              </div>
            </aside>
          </div>
        </motion.div>
      </main>
    </div>
  );
}
