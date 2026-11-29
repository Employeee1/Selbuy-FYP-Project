import { useEffect, useMemo, useState } from "react";
import { API_BASE } from "../lib/api";
import { connectRealtime } from "../lib/realtime";
import { motion, AnimatePresence } from "framer-motion";
import RecommendationShelf from "../components/ecommerce/RecommendationShelf";
import { useNavigate } from "react-router";
import { useCart } from "../context/CartContext";

/* ============================================================
   BUYER ORDERS — Table + Drawer
   Search · Filters · Stats · Drag & Drop · Live Updates
   ============================================================ */

/* -------------------- Icons -------------------- */
const IconClock = ({ className = "" }: { className?: string }) => (
  <svg className={className} width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
    <circle cx="12" cy="12" r="10" />
    <polyline points="12 6 12 12 16 14" />
  </svg>
);
const IconTruck = ({ className = "" }: { className?: string }) => (
  <svg className={className} width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
    <rect x="1" y="3" width="15" height="13" rx="1" />
    <polygon points="16 8 20 8 23 11 23 16 16 16 16 8" />
    <circle cx="5.5" cy="18.5" r="2.5" />
    <circle cx="18.5" cy="18.5" r="2.5" />
  </svg>
);
const IconHome = ({ className = "" }: { className?: string }) => (
  <svg className={className} width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
    <path d="M3 9l9-7 9 7v11a2 2 0 01-2 2H5a2 2 0 01-2-2z" />
    <polyline points="9 22 9 12 15 12 15 22" />
  </svg>
);
const IconX = ({ className = "" }: { className?: string }) => (
  <svg className={className} width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
    <circle cx="12" cy="12" r="10" />
    <line x1="15" y1="9" x2="9" y2="15" />
    <line x1="9" y1="9" x2="15" y2="15" />
  </svg>
);
const IconDownload = ({ className = "" }: { className?: string }) => (
  <svg className={className} width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    <path d="M21 15v4a2 2 0 01-2 2H5a2 2 0 01-2-2v-4" />
    <polyline points="7 10 12 15 17 10" />
    <line x1="12" y1="15" x2="12" y2="3" />
  </svg>
);
const IconRefresh = ({ className = "" }: { className?: string }) => (
  <svg className={className} width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    <polyline points="23 4 23 10 17 10" />
    <polyline points="1 20 1 14 7 14" />
    <path d="M3.51 9a9 9 0 0114.85-3.36L23 10M1 14l4.64 4.36A9 9 0 0020.49 15" />
  </svg>
);
const IconSearch = ({ className = "" }: { className?: string }) => (
  <svg className={className} width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
    <circle cx="11" cy="11" r="8" />
    <line x1="21" y1="21" x2="16.65" y2="16.65" />
  </svg>
);
const IconSliders = ({ className = "" }: { className?: string }) => (
  <svg className={className} width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
    <line x1="4" y1="21" x2="4" y2="14" />
    <line x1="4" y1="10" x2="4" y2="3" />
    <line x1="12" y1="21" x2="12" y2="12" />
    <line x1="12" y1="8" x2="12" y2="3" />
    <line x1="20" y1="21" x2="20" y2="16" />
    <line x1="20" y1="12" x2="20" y2="3" />
    <line x1="1" y1="14" x2="7" y2="14" />
    <line x1="9" y1="8" x2="15" y2="8" />
    <line x1="17" y1="16" x2="23" y2="16" />
  </svg>
);
const IconSparkles = ({ className = "" }: { className?: string }) => (
  <svg className={className} width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
    <path d="M12 3l1.9 5.7L19.6 10l-5.7 1.9L12 17.6l-1.9-5.7L4.4 10l5.7-1.9L12 3z" />
    <path d="M19 15l.9 2.6L22.5 18l-2.6.9L19 21.5l-.9-2.6L15.5 18l2.6-.9L19 15z" />
  </svg>
);
const COLUMNS = [
  { id: "pending", title: "Pending", icon: IconClock, gradient: "from-amber-400 to-orange-400", bg: "bg-amber-50 dark:bg-amber-500/10", border: "border-amber-200 dark:border-amber-500/30", text: "text-amber-700 dark:text-amber-300", dot: "bg-amber-500" },
  { id: "processing", title: "Processing", icon: IconTruck, gradient: "from-sky-400 to-blue-400", bg: "bg-sky-50 dark:bg-sky-500/10", border: "border-sky-200 dark:border-sky-500/30", text: "text-sky-700 dark:text-sky-300", dot: "bg-sky-500" },
  { id: "completed", title: "Completed", icon: IconHome, gradient: "from-emerald-400 to-green-400", bg: "bg-emerald-50 dark:bg-emerald-500/10", border: "border-emerald-200 dark:border-emerald-500/30", text: "text-emerald-700 dark:text-emerald-300", dot: "bg-emerald-500" },
  { id: "delayed", title: "Delayed", icon: IconClock, gradient: "from-orange-400 to-red-400", bg: "bg-orange-50 dark:bg-orange-500/10", border: "border-orange-200 dark:border-orange-500/30", text: "text-orange-700 dark:text-orange-300", dot: "bg-orange-500" },
  { id: "cancelled", title: "Cancelled", icon: IconX, gradient: "from-red-400 to-rose-400", bg: "bg-red-50 dark:bg-red-500/10", border: "border-red-200 dark:border-red-500/30", text: "text-red-700 dark:text-red-300", dot: "bg-red-500" },
];

function orderStatus(order: any) {
  const status = String(order.status || "pending").toLowerCase();
  if (["cancelled", "canceled", "returned"].includes(status)) return "cancelled";
  if (["delivered", "completed"].includes(status)) return "completed";
  if (["pending", "confirmed", "processing", "shipped"].includes(status) && Date.now() - new Date(order.created_at || 0).getTime() > 7 * 86400000) return "delayed";
  return ["confirmed", "processing", "shipped"].includes(status) ? "processing" : "pending";
}

function formatPrice(n: number) {
  return `Rs. ${Number(n || 0).toLocaleString("en-PK")}`;
}
function formatDate(d?: string) {
  if (!d) return "—";
  return new Date(d).toLocaleDateString("en-PK", {
    day: "numeric",
    month: "short",
    year: "numeric",
  });
}

/* ============================================================
   MAIN
   ============================================================ */
export default function BuyerOrders() {
  const [orders, setOrders] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [drawerOrder, setDrawerOrder] = useState<any>(null);
  const [error, setError] = useState("");
  const [search, setSearch] = useState("");
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [statusFilter, setStatusFilter] = useState("");
  const [dateFilter, setDateFilter] = useState("");
  const [amountMin, setAmountMin] = useState("");
  const [amountMax, setAmountMax] = useState("");
  const [sortBy, setSortBy] = useState<"newest" | "oldest" | "amount_high" | "amount_low">("newest");


  useEffect(() => {
    const token = localStorage.getItem("token");
    if (!token) {
      setLoading(false);
      return;
    }
    let active = true;
    const loadOrders = () =>
      fetch(`${API_BASE}/orders/my`, { headers: { Authorization: `Bearer ${token}` } })
        .then((res) => res.json())
        .then((json) => {
          if (!active) return;
          if (json.success && Array.isArray(json.orders || json.data)) setOrders(json.orders || json.data);
          else setError(json.message || "Unable to load orders.");
        })
        .catch(() => {
          if (active) setError("Unable to load orders. Please try again.");
        })
        .finally(() => {
          if (active) setLoading(false);
        });
    void loadOrders();
    const disconnect = connectRealtime((event) => {
      if (event.type === "orders") void loadOrders();
    });
    window.addEventListener("selbuy:recommendation-signal", loadOrders);
    return () => {
      active = false;
      disconnect();
      window.removeEventListener("selbuy:recommendation-signal", loadOrders);
    };
  }, []);

  const cancelOrder = async (orderId: string) => {
    if (!window.confirm("Cancel this order?")) return;
    const token = localStorage.getItem("token") || "";
    try {
      const response = await fetch(`${API_BASE}/orders/${orderId}/cancel`, {
        method: "POST",
        headers: { Authorization: `Bearer ${token}` },
      });
      const result = await response.json();
      if (!response.ok || !result.success) {
        throw new Error(result.message || "Unable to cancel order");
      }
      setOrders((current) => current.map((order) => (order.id === orderId ? result.data : order)));
      setDrawerOrder(result.data);
      setError("");
    } catch (cancelError) {
      setError(cancelError instanceof Error ? cancelError.message : "Unable to cancel order");
    }
  };

  /* -------------------- Drag & Drop handlers -------------------- */
  /* -------------------- Filtering + Sorting -------------------- */
  const filteredOrders = useMemo(() => {
    let list = [...orders];

    // Search: order id, product title, shipping name, city
    const q = search.trim().toLowerCase();
    if (q) {
      list = list.filter((o) => {
        const idMatch = String(o.id || "").toLowerCase().includes(q);
        const productMatch = (o.items || []).some((it: any) =>
          String(it.products?.title || "").toLowerCase().includes(q)
        );
        const nameMatch = String(o.shipping_name || "").toLowerCase().includes(q);
        const cityMatch = String(o.shipping_city || "").toLowerCase().includes(q);
        return idMatch || productMatch || nameMatch || cityMatch;
      });
    }

    // Status filter (uses the same bucket logic as columns)
    if (statusFilter) {
      list = list.filter((o) => orderStatus(o) === statusFilter);
    }

    // Date filter: last 7 / 30 / 90 days
    if (dateFilter) {
      const days = Number(dateFilter);
      const cutoff = Date.now() - days * 86400000;
      list = list.filter((o) => new Date(o.created_at || 0).getTime() >= cutoff);
    }

    // Amount range
    if (amountMin !== "") {
      list = list.filter((o) => Number(o.total_amount || o.total || 0) >= Number(amountMin));
    }
    if (amountMax !== "") {
      list = list.filter((o) => Number(o.total_amount || o.total || 0) <= Number(amountMax));
    }

    // Sort
    switch (sortBy) {
      case "oldest":
        list.sort((a, b) => new Date(a.created_at || 0).getTime() - new Date(b.created_at || 0).getTime());
        break;
      case "amount_high":
        list.sort((a, b) => Number(b.total_amount || b.total || 0) - Number(a.total_amount || a.total || 0));
        break;
      case "amount_low":
        list.sort((a, b) => Number(a.total_amount || a.total || 0) - Number(b.total_amount || b.total || 0));
        break;
      case "newest":
      default:
        list.sort((a, b) => new Date(b.created_at || 0).getTime() - new Date(a.created_at || 0).getTime());
    }

    return list;
  }, [orders, search, statusFilter, dateFilter, amountMin, amountMax, sortBy]);


  const activeFilterCount =
    (statusFilter ? 1 : 0) +
    (dateFilter ? 1 : 0) +
    (amountMin !== "" || amountMax !== "" ? 1 : 0);

  const clearFilters = () => {
    setStatusFilter("");
    setDateFilter("");
    setAmountMin("");
    setAmountMax("");
  };

  if (loading) {
    return (
      <div className="flex min-h-[50vh] items-center justify-center bg-white dark:bg-gradient-to-br dark:from-gray-950 dark:via-gray-950 dark:to-gray-900">
        <div className="relative h-14 w-14">
          <div className="absolute inset-0 animate-ping rounded-full border-2 border-indigo-300/50 dark:border-indigo-500/30" />
          <div className="h-14 w-14 animate-spin rounded-full border-2 border-transparent border-t-indigo-500 border-r-cyan-400" />
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-white dark:bg-gradient-to-br dark:from-gray-950 dark:via-gray-950 dark:to-gray-900 text-slate-800 dark:text-gray-100">
      {/* Soft ambient background */}
      <div className="pointer-events-none fixed inset-0 overflow-hidden">
        <div className="absolute hidden dark:block -left-40 -top-40 h-[500px] w-[500px] rounded-full bg-indigo-200/15 blur-[140px]" />
        <div className="absolute hidden dark:block -right-40 top-1/3 h-[500px] w-[500px] rounded-full bg-cyan-200/10 blur-[140px]" />
      </div>

      <div className="relative mx-auto max-w-7xl space-y-6 px-4 py-8 sm:px-6 lg:px-8">
        {/* Alert */}
        <AnimatePresence>
          {error && (
            <motion.p
              initial={{ opacity: 0, y: -10 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -10 }}
              role="alert"
              className="flex items-center gap-3 rounded-2xl border border-red-200 dark:border-red-500/30 bg-red-50/80 dark:bg-red-500/10 px-4 py-3 text-sm text-red-700 dark:text-red-300 shadow-sm backdrop-blur-xl"
            >
              <span className="flex h-6 w-6 items-center justify-center rounded-full bg-red-100 dark:bg-red-500/20 text-red-600 dark:text-red-400">!</span>
              {error}
            </motion.p>
          )}
        </AnimatePresence>

        {/* Header */}
        <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <div className="mb-2 flex items-center gap-2">
              <span className="inline-flex items-center gap-1.5 rounded-full border border-indigo-200 dark:border-indigo-500/30 bg-indigo-50 dark:bg-indigo-500/10 px-3 py-1 text-[10px] font-semibold uppercase tracking-widest text-indigo-600 dark:text-indigo-400">
                <IconSparkles /> Order Tracking
              </span>
            </div>
            <h1 className="text-3xl font-bold tracking-tight text-slate-900 dark:text-white sm:text-4xl">
              My Orders
            </h1>
            <p className="mt-1 text-sm text-slate-500 dark:text-gray-400">
              Track your orders and review their latest fulfillment status
            </p>
          </div>
          <div className="flex items-center gap-3">
            <div className="flex items-center gap-2 rounded-2xl border border-emerald-200 dark:border-emerald-500/30 bg-emerald-50/80 dark:bg-emerald-500/10 px-4 py-2.5 shadow-sm backdrop-blur-xl">
              <span className="relative flex h-2.5 w-2.5">
                <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-400 opacity-75" />
                <span className="relative inline-flex h-2.5 w-2.5 rounded-full bg-emerald-500" />
              </span>
              <span className="text-xs font-medium text-emerald-700 dark:text-emerald-300">Live Sync</span>
            </div>
          </div>
        </div>

        {/* Toolbar */}
        <div className="flex flex-wrap items-center gap-3 rounded-2xl border border-white bg-white/80 dark:bg-gray-900/80 p-3 shadow-lg shadow-slate-200/50 dark:shadow-none backdrop-blur-xl">
          <div className="relative min-w-[200px] flex-1">
            <IconSearch className="absolute left-3 top-1/2 z-10 -translate-y-1/2 text-slate-400 dark:text-gray-500" />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search orders by ID, product, name, or city..."
              className="h-10 w-full rounded-xl border border-slate-200 dark:border-gray-700 bg-slate-50/80 dark:bg-gray-800/80 pl-9 pr-9 text-sm text-slate-800 dark:text-gray-100 placeholder-slate-400 dark:placeholder-gray-500 outline-none transition focus:border-indigo-300 dark:focus:border-indigo-500/50 focus:bg-white dark:focus:bg-gray-800 focus:ring-2 focus:ring-indigo-100 dark:focus:ring-indigo-500/30"
            />
            {search && (
              <button
                onClick={() => setSearch("")}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 dark:text-gray-500 hover:text-slate-600 dark:hover:text-white"
              >
                <IconX className="h-3.5 w-3.5" />
              </button>
            )}
          </div>

          <select
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value as any)}
            aria-label="Sort orders"
            className="h-10 rounded-xl border border-slate-200 dark:border-gray-700 bg-slate-50/80 dark:bg-gray-800/80 px-3 text-sm text-slate-700 dark:text-gray-200 outline-none focus:border-indigo-300 dark:focus:border-indigo-500/50"
          >
            <option value="newest">Newest first</option>
            <option value="oldest">Oldest first</option>
            <option value="amount_high">Amount: high to low</option>
            <option value="amount_low">Amount: low to high</option>
          </select>

          <button
            onClick={() => setFiltersOpen((v) => !v)}
            className={`flex h-10 items-center gap-2 rounded-xl border px-3.5 text-sm font-medium transition ${
              filtersOpen || activeFilterCount > 0
                ? "border-indigo-200 dark:border-indigo-500/30 bg-indigo-50 dark:bg-indigo-500/10 text-indigo-600 dark:text-indigo-400"
                : "border-slate-200 dark:border-gray-700 bg-slate-50/80 dark:bg-gray-800/80 text-slate-600 dark:text-gray-300 hover:border-indigo-200 dark:hover:border-indigo-500/50 hover:bg-indigo-50 dark:hover:bg-indigo-500/10 hover:text-indigo-600"
            }`}
          >
            <IconSliders />
            Filters
            {activeFilterCount > 0 && (
              <span className="flex h-5 w-5 items-center justify-center rounded-full bg-indigo-100 dark:bg-indigo-500/20 text-[10px] font-bold text-indigo-600 dark:text-indigo-400">
                {activeFilterCount}
              </span>
            )}
          </button>
        </div>

        {/* Filter Panel */}
        <AnimatePresence>
          {filtersOpen && (
            <motion.div
              initial={{ opacity: 0, height: 0 }}
              animate={{ opacity: 1, height: "auto" }}
              exit={{ opacity: 0, height: 0 }}
              className="overflow-hidden"
            >
              <div className="grid grid-cols-1 gap-3 rounded-2xl border border-slate-200 dark:border-gray-700 bg-white dark:bg-gray-900 p-4 shadow-sm sm:grid-cols-2 lg:grid-cols-4">
                <div>
                  <label className="mb-1.5 block text-xs font-medium text-slate-500 dark:text-gray-400">Status</label>
                  <select
                    value={statusFilter}
                    onChange={(e) => setStatusFilter(e.target.value)}
                    className="h-10 w-full rounded-xl border border-slate-200 dark:border-gray-700 bg-slate-50 dark:bg-gray-800 px-3 text-sm text-slate-700 dark:text-gray-200 outline-none focus:border-indigo-300 dark:focus:border-indigo-500/50 focus:bg-white dark:focus:bg-gray-800"
                  >
                    <option value="">All statuses</option>
                    {COLUMNS.map((c) => (
                      <option key={c.id} value={c.id}>{c.title}</option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="mb-1.5 block text-xs font-medium text-slate-500 dark:text-gray-400">Date range</label>
                  <select
                    value={dateFilter}
                    onChange={(e) => setDateFilter(e.target.value)}
                    className="h-10 w-full rounded-xl border border-slate-200 dark:border-gray-700 bg-slate-50 dark:bg-gray-800 px-3 text-sm text-slate-700 dark:text-gray-200 outline-none focus:border-indigo-300 dark:focus:border-indigo-500/50 focus:bg-white dark:focus:bg-gray-800"
                  >
                    <option value="">Any time</option>
                    <option value="7">Last 7 days</option>
                    <option value="30">Last 30 days</option>
                    <option value="90">Last 90 days</option>
                  </select>
                </div>

                <div>
                  <label className="mb-1.5 block text-xs font-medium text-slate-500 dark:text-gray-400">Min amount</label>
                  <input
                    type="number"
                    value={amountMin}
                    onChange={(e) => setAmountMin(e.target.value)}
                    placeholder="Rs. 0"
                    className="h-10 w-full rounded-xl border border-slate-200 dark:border-gray-700 bg-slate-50 dark:bg-gray-800 px-3 text-sm text-slate-700 dark:text-gray-200 placeholder-slate-400 dark:placeholder-gray-500 outline-none focus:border-indigo-300 dark:focus:border-indigo-500/50 focus:bg-white dark:focus:bg-gray-800"
                  />
                </div>

                <div>
                  <label className="mb-1.5 block text-xs font-medium text-slate-500 dark:text-gray-400">Max amount</label>
                  <input
                    type="number"
                    value={amountMax}
                    onChange={(e) => setAmountMax(e.target.value)}
                    placeholder="Rs. 100,000"
                    className="h-10 w-full rounded-xl border border-slate-200 dark:border-gray-700 bg-slate-50 dark:bg-gray-800 px-3 text-sm text-slate-700 dark:text-gray-200 placeholder-slate-400 dark:placeholder-gray-500 outline-none focus:border-indigo-300 dark:focus:border-indigo-500/50 focus:bg-white dark:focus:bg-gray-800"
                  />
                </div>

                <div className="flex items-end sm:col-span-2 lg:col-span-4">
                  <button
                    onClick={clearFilters}
                    className="rounded-xl border border-slate-200 dark:border-gray-700 px-4 py-2 text-xs font-medium text-slate-500 dark:text-gray-400 transition hover:bg-slate-50 dark:hover:bg-gray-800 hover:text-slate-700 dark:hover:text-white"
                  >
                    Clear all filters
                  </button>
                </div>
              </div>
            </motion.div>
          )}
        </AnimatePresence>

        {/* Orders table */}
        {filteredOrders.length > 0 && (
          <div className="overflow-x-auto rounded-3xl border border-slate-200 dark:border-gray-700 bg-white dark:bg-gray-900 shadow-sm">
            <table className="w-full min-w-[980px] text-left">
              <thead className="bg-slate-50 dark:bg-gray-800 text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-gray-400">
                <tr>
                  <th className="px-6 py-4">Order</th>
                  <th className="px-3 py-4">Product</th>
                  <th className="px-3 py-4">Date</th>
                  <th className="px-3 py-4">Items</th>
                  <th className="px-3 py-4">Total</th>
                  <th className="px-3 py-4">Payment</th>
                  <th className="px-3 py-4">Status</th>
                  <th className="px-6 py-4 text-right">Details</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-gray-800">
                {filteredOrders.map((order: any) => {
                  const items = order.items || [];
                  const firstItem = items[0] || {};
                  const productName =
                    firstItem.title || firstItem.product_name || firstItem.products?.title || "Order item";
                  const thumb =
                    firstItem.image ||
                    firstItem.product_image ||
                    firstItem.products?.images?.[0] ||
                    "https://via.placeholder.com/300?text=No+Image";
                  const totalQty = items.reduce(
                    (sum: number, i: any) => sum + (Number(i.quantity || 1) || 1),
                    0
                  );
                  const bucket = orderStatus(order);
                  const col = COLUMNS.find((c) => c.id === bucket) || COLUMNS[0];
                  const payment =
                    order.payment_method === "bank_transfer"
                      ? "Bank transfer"
                      : order.payment_method === "cod" || !order.payment_method
                        ? "Cash on delivery"
                        : String(order.payment_method).replace(/_/g, " ");
                  return (
                    <tr
                      key={order.id}
                      onClick={() => setDrawerOrder(order)}
                      className="cursor-pointer transition hover:bg-indigo-50/40 dark:hover:bg-indigo-500/10"
                    >
                      <td className="px-6 py-4 text-sm font-bold text-slate-900 dark:text-white">#{order.id?.slice(0, 8) || "—"}</td>
                      <td className="px-3 py-4">
                        <div className="flex items-center gap-3">
                          <img
                            src={thumb}
                            alt=""
                            className="h-14 w-14 shrink-0 rounded-xl border border-slate-200 dark:border-gray-700 object-cover"
                          />
                          <div className="min-w-0">
                            <p className="line-clamp-1 text-sm font-semibold text-slate-800 dark:text-gray-100">{productName}</p>
                            {items.length > 1 && (
                              <p className="text-xs text-slate-500 dark:text-gray-400">+{items.length - 1} more item{items.length > 2 ? "s" : ""}</p>
                            )}
                          </div>
                        </div>
                      </td>
                      <td className="whitespace-nowrap px-3 py-4 text-sm text-slate-500 dark:text-gray-400">{formatDate(order.created_at)}</td>
                      <td className="px-3 py-4 text-sm text-slate-600 dark:text-gray-300">{totalQty || items.length || 1}</td>
                      <td className="whitespace-nowrap px-3 py-4 text-sm font-bold text-slate-900 dark:text-white">
                        {formatPrice(order.total_amount || order.total)}
                      </td>
                      <td className="whitespace-nowrap px-3 py-4 text-sm text-slate-600 dark:text-gray-300">{payment}</td>
                      <td className="px-3 py-4">
                        <span className={`inline-flex rounded-lg px-2.5 py-1 text-xs font-semibold ${col.bg} ${col.text}`}>
                          {col.title}
                        </span>
                      </td>
                      <td className="px-6 py-4 text-right">
                        <button
                          type="button"
                          onClick={(e) => { e.stopPropagation(); setDrawerOrder(order); }}
                          className="rounded-xl border border-slate-200 dark:border-gray-700 px-3.5 py-1.5 text-xs font-semibold text-indigo-600 dark:text-indigo-400 transition hover:border-indigo-200 dark:hover:border-indigo-500/50 hover:bg-indigo-50 dark:hover:bg-indigo-500/10"
                        >
                          View
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}

        {/* No results */}
        {filteredOrders.length === 0 && orders.length > 0 && (
          <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-slate-200 dark:border-gray-700 bg-white/60 dark:bg-gray-900/60 py-16 text-center">
            <div className="mb-3 flex h-14 w-14 items-center justify-center rounded-2xl border border-slate-200 dark:border-gray-700 bg-white dark:bg-gray-900 shadow-sm">
              <IconSearch className="text-slate-400 dark:text-gray-500" />
            </div>
            <p className="text-sm font-medium text-slate-600 dark:text-gray-300">No orders match your filters</p>
            <p className="mt-1 text-xs text-slate-400 dark:text-gray-500">Try adjusting your search or filters</p>
            <button
              onClick={() => { clearFilters(); setSearch(""); }}
              className="mt-4 rounded-xl bg-indigo-600 px-4 py-2 text-xs font-semibold text-white shadow-sm transition hover:bg-indigo-700"
            >
              Clear all
            </button>
          </div>
        )}
        <RecommendationShelf title="You may also like" limit={4} />
      </div>

      {/* Drawer */}
      <AnimatePresence>
        {drawerOrder && (
          <OrderDrawer
            order={drawerOrder}
            onClose={() => setDrawerOrder(null)}
            onCancel={() => void cancelOrder(drawerOrder.id)}
          />
        )}
      </AnimatePresence>
    </div>
  );
}

/* ============================================================
   INVOICE — opens a printable invoice (user can print or "Save as PDF")
   ============================================================ */
function escapeHtml(value: unknown) {
  return String(value ?? "").replace(/[&<>"']/g, (c) => (
    { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c] as string
  ));
}

function paymentLabel(method?: string) {
  if (method === "bank_transfer") return "Bank transfer";
  if (!method || method === "cod") return "Cash on delivery";
  return String(method).replace(/_/g, " ");
}

/** Returns false if the browser blocked the new window. */
function openInvoice(order: any): boolean {
  const items: any[] = order.items || [];
  const rows = items.map((it) => {
    const qty = Number(it.quantity || 1) || 1;
    const price = Number(it.price || 0);
    return `<tr>
      <td>${escapeHtml(it.title || it.product_name || "Item")}</td>
      <td class="num">${qty}</td>
      <td class="num">${escapeHtml(formatPrice(price))}</td>
      <td class="num">${escapeHtml(formatPrice(price * qty))}</td>
    </tr>`;
  }).join("");
  const orderNo = String(order.id || "").slice(0, 8).toUpperCase();
  const html = `<!DOCTYPE html><html><head><meta charset="utf-8">
<title>Invoice ${escapeHtml(orderNo)} - Selbuy</title>
<style>
  body{font-family:Arial,Helvetica,sans-serif;color:#1e293b;margin:40px;font-size:14px}
  h1{margin:0;font-size:26px;color:#4f46e5} .muted{color:#64748b}
  .head{display:flex;justify-content:space-between;align-items:flex-start;margin-bottom:28px}
  .box{border:1px solid #e2e8f0;border-radius:8px;padding:12px 16px;margin-bottom:20px}
  table{width:100%;border-collapse:collapse;margin-top:8px}
  th,td{border-bottom:1px solid #e2e8f0;padding:10px 8px;text-align:left}
  th{background:#f8fafc;font-size:12px;text-transform:uppercase;color:#64748b}
  .num{text-align:right} .total td{font-weight:bold;font-size:16px;border-bottom:none}
  .actions{margin-top:28px} button{padding:10px 18px;border:0;border-radius:6px;background:#4f46e5;color:#fff;cursor:pointer}
  @media print{.actions{display:none} body{margin:16px}}
</style></head><body>
<div class="head">
  <div><h1>Selbuy</h1><div class="muted">Order invoice</div></div>
  <div style="text-align:right">
    <div><b>Invoice #${escapeHtml(orderNo)}</b></div>
    <div class="muted">Date: ${escapeHtml(formatDate(order.created_at))}</div>
    <div class="muted">Status: ${escapeHtml(order.status || "pending")}</div>
  </div>
</div>
<div class="box">
  <b>Bill to</b><br>${escapeHtml(order.shipping_name || "Buyer")}<br>
  ${escapeHtml(order.shipping_address || "")}${order.shipping_city ? ", " + escapeHtml(order.shipping_city) : ""}<br>
  ${escapeHtml(order.shipping_phone || "")}
</div>
<div class="box"><b>Payment method:</b> ${escapeHtml(paymentLabel(order.payment_method))}</div>
<table>
  <thead><tr><th>Item</th><th class="num">Qty</th><th class="num">Unit price</th><th class="num">Amount</th></tr></thead>
  <tbody>${rows || '<tr><td colspan="4" class="muted">No items</td></tr>'}</tbody>
  <tfoot><tr class="total"><td colspan="3" class="num">Total</td><td class="num">${escapeHtml(formatPrice(order.total_amount || order.total))}</td></tr></tfoot>
</table>
<p class="muted" style="margin-top:24px">This is a system-generated invoice from Selbuy.</p>
<div class="actions"><button onclick="window.print()">Print / Save as PDF</button></div>
</body></html>`;
  const win = window.open("", "_blank");
  if (!win) return false;
  win.document.open();
  win.document.write(html);
  win.document.close();
  return true;
}

/* ============================================================
   SELLER CONTACT (proposal 4.15)
   Seller name + registered phone appear only after the seller
   confirms the order. The backend decides; this only displays.
   ============================================================ */
type SellerContact = {
  seller_id: string;
  name: string;
  phone: string | null;
  phone_available: boolean;
  items: string[];
};

function whatsappLink(phone: string) {
  let digits = phone.replace(/\D/g, "");
  if (/^03\d{9}$/.test(digits)) digits = `92${digits.slice(1)}`;
  return digits.length >= 10 && digits.length <= 15 ? `https://wa.me/${digits}` : "";
}

function SellerContactCard({ order }: { order: any }) {
  const status = String(order.status || "").toLowerCase();
  if (["cancelled", "canceled", "returned", "rejected"].includes(status)) return null;
  const contacts: SellerContact[] = Array.isArray(order.seller_contacts) ? order.seller_contacts : [];
  const pending = Number(order.contact_pending_sellers || 0);
  if (!contacts.length && !pending) return null;

  return (
    <div className="mb-6 rounded-2xl border border-indigo-100 dark:border-indigo-500/30 bg-indigo-50/40 dark:bg-indigo-500/10 p-4">
      <h3 className="mb-3 text-sm font-semibold text-slate-800 dark:text-gray-100">Seller Contact</h3>

      {contacts.map((contact) => {
        const wa = contact.phone ? whatsappLink(contact.phone) : "";
        return (
          <div key={contact.seller_id} className="mb-3 rounded-xl border border-slate-200 dark:border-gray-700 bg-white dark:bg-gray-900 p-3 last:mb-0">
            <p className="text-sm font-semibold text-slate-800 dark:text-gray-100">{contact.name}</p>
            {contact.items?.length > 0 && (
              <p className="line-clamp-1 text-xs text-slate-500 dark:text-gray-400">For: {contact.items.join(", ")}</p>
            )}
            {contact.phone_available && contact.phone ? (
              <div className="mt-2 flex flex-wrap items-center gap-2">
                <span className="text-sm font-medium text-slate-700 dark:text-gray-200">{contact.phone}</span>
                <a
                  href={`tel:${contact.phone.replace(/[^\d+]/g, "")}`}
                  className="rounded-lg border border-slate-200 dark:border-gray-700 px-2.5 py-1 text-xs font-semibold text-indigo-600 dark:text-indigo-400 hover:bg-indigo-50 dark:hover:bg-indigo-500/10"
                >
                  Call
                </a>
                {wa && (
                  <a
                    href={wa}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="rounded-lg border border-emerald-200 dark:border-emerald-500/30 px-2.5 py-1 text-xs font-semibold text-emerald-700 dark:text-emerald-300 hover:bg-emerald-50 dark:hover:bg-emerald-500/10"
                  >
                    WhatsApp
                  </a>
                )}
              </div>
            ) : (
              <p className="mt-2 text-xs text-amber-700 dark:text-amber-300">This seller has not added a valid phone number yet.</p>
            )}
          </div>
        );
      })}

      {pending > 0 && (
        <p className="text-xs text-slate-500 dark:text-gray-400">
          {contacts.length ? "Other seller contact details" : "The seller's contact details"} will appear here once the seller confirms your order.
        </p>
      )}

      {contacts.length > 0 && (
        <p className="mt-3 text-[11px] leading-relaxed text-slate-500 dark:text-gray-400">
          Meet in a public place and inspect the item before completing the purchase.
        </p>
      )}
    </div>
  );
}

/* ============================================================
   ORDER DRAWER
   ============================================================ */
function OrderDrawer({
  order,
  onClose,
  onCancel,
}: {
  order: any;
  onClose: () => void;
  onCancel: () => void;
}) {
  const steps = ["pending", "confirmed", "processing", "shipped", "delivered"];
  const current = steps.indexOf((order.status || "pending").toLowerCase());
  const { addToCart } = useCart();
  const navigate = useNavigate();
  const [reordering, setReordering] = useState(false);
  const [actionMessage, setActionMessage] = useState("");

  const downloadInvoice = () => {
    setActionMessage(openInvoice(order) ? "" : "Allow pop-ups for this site to open the invoice.");
  };

  /** Adds this order's items back to the cart. Unavailable items are skipped and listed. */
  const reorder = async () => {
    const items: any[] = (order.items || []).filter((it: any) => it.product_id);
    if (!items.length) {
      setActionMessage("These items can no longer be re-ordered.");
      return;
    }
    setReordering(true);
    setActionMessage("");
    const failed: string[] = [];
    let added = 0;
    for (const it of items) {
      const qty = Math.min(99, Math.max(1, Number(it.quantity || 1) || 1));
      const result = await addToCart({ id: String(it.product_id) }, qty);
      if (result?.ok) added += 1;
      else failed.push(`${it.title || it.product_name || "Item"} (${result?.message || "unavailable"})`);
    }
    setReordering(false);
    if (added && !failed.length) {
      navigate("/cart");
      return;
    }
    if (added) {
      setActionMessage(`${added} item(s) added to your cart. Not added: ${failed.join("; ")}.`);
      return;
    }
    setActionMessage(`None of these items could be added: ${failed.join("; ")}.`);
  };

  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      onClick={onClose}
      className="fixed inset-0 z-50 flex justify-end bg-slate-900/40 backdrop-blur-sm"
    >
      <motion.div
        initial={{ x: 500 }}
        animate={{ x: 0 }}
        exit={{ x: 500 }}
        transition={{ type: "spring", damping: 30 }}
        onClick={(e) => e.stopPropagation()}
        className="h-full w-full max-w-lg overflow-y-auto border-l border-slate-200 dark:border-gray-700 bg-white dark:bg-gray-900 p-6 shadow-2xl"
      >
        <div className="mb-6 flex items-center justify-between">
          <div>
            <h2 className="text-lg font-bold text-slate-900 dark:text-white">
              Order #{order.id?.slice(0, 8)}
            </h2>
            <p className="text-xs text-slate-500 dark:text-gray-400">
              Placed on {formatDate(order.created_at)}
            </p>
          </div>
          <button
            onClick={onClose}
            className="flex h-9 w-9 items-center justify-center rounded-xl border border-slate-200 dark:border-gray-700 text-slate-500 dark:text-gray-400 transition hover:bg-slate-50 dark:hover:bg-gray-800"
          >
            <IconX />
          </button>
        </div>

        {/* Timeline */}
        <div className="mb-6 rounded-2xl border border-slate-200 dark:border-gray-700 bg-slate-50 dark:bg-gray-800 p-4">
          <h3 className="mb-3 text-sm font-semibold text-slate-800 dark:text-gray-100">Order Timeline</h3>
          <div className="flex items-center gap-1">
            {steps.map((s, i) => (
              <div key={s} className="flex flex-1 items-center">
                <div className="flex flex-col items-center gap-1">
                  <div
                    className={`grid h-7 w-7 place-items-center rounded-full text-xs font-bold transition ${
                      i <= current
                        ? "bg-gradient-to-br from-indigo-500 to-purple-600 text-white shadow-md"
                        : "bg-slate-200 dark:bg-gray-700 text-slate-600 dark:text-gray-300"
                    }`}
                  >
                    {i + 1}
                  </div>
                  <span className="text-[10px] capitalize text-slate-500 dark:text-gray-400">{s}</span>
                </div>
                {i < steps.length - 1 && (
                  <div
                    className={`mx-1 h-0.5 flex-1 ${
                      i < current ? "bg-indigo-500" : "bg-slate-200 dark:bg-gray-700"
                    }`}
                  />
                )}
              </div>
            ))}
          </div>
          {["cancelled", "returned"].includes(String(order.status || "").toLowerCase()) && (
            <p className="mt-3 text-xs font-medium capitalize text-rose-600 dark:text-rose-400">
              Current status: {order.status}
            </p>
          )}
          {Array.isArray(order.status_history) && order.status_history.length > 0 && (
            <ol className="mt-4 space-y-2 border-t border-slate-200 dark:border-gray-700 pt-3">
              {order.status_history.map((entry: any) => (
                <li key={entry.id} className="flex justify-between gap-3 text-xs text-slate-500 dark:text-gray-400">
                  <span className="font-medium capitalize text-slate-700 dark:text-gray-200">{entry.status}</span>
                  <time dateTime={entry.created_at}>{formatDate(entry.created_at)}</time>
                </li>
              ))}
            </ol>
          )}
        </div>

        {/* Items */}
        <div className="mb-6">
          <h3 className="mb-3 text-sm font-semibold text-slate-800 dark:text-gray-100">Items</h3>
          <div className="space-y-2.5">
            {(order.items || []).map((it: any, i: number) => (
              <div
                key={i}
                className="flex items-center gap-3 rounded-xl border border-slate-200 dark:border-gray-700 bg-white dark:bg-gray-900 p-3"
              >
                <img
                  src={it.image || it.product_image || it.products?.images?.[0] || "https://via.placeholder.com/60"}
                  alt=""
                  className="h-12 w-12 rounded-lg object-cover"
                />
                <div className="min-w-0 flex-1">
                  <p className="line-clamp-1 text-sm font-medium text-slate-800 dark:text-gray-100">
                    {it.title || it.product_name || it.products?.title || "Item"}
                  </p>
                  <p className="text-xs text-slate-500 dark:text-gray-400">Qty: {it.quantity || 1}</p>
                </div>
                <span className="text-sm font-semibold text-indigo-600 dark:text-indigo-400">
                  {formatPrice(it.price || it.products?.price || 0)}
                </span>
              </div>
            ))}
          </div>
        </div>

        {["pending", "confirmed"].includes(String(order.status || "").toLowerCase()) && (
          <button
            type="button"
            onClick={onCancel}
            className="mb-6 w-full rounded-xl border border-rose-200 dark:border-rose-500/30 px-4 py-2.5 text-sm font-semibold text-rose-600 dark:text-rose-400 transition hover:bg-rose-50 dark:hover:bg-rose-500/10"
          >
            Cancel order
          </button>
        )}

        <SellerContactCard order={order} />

        {/* Shipping */}
        <div className="mb-6 rounded-2xl border border-slate-200 dark:border-gray-700 p-4">
          <h3 className="mb-2 text-sm font-semibold text-slate-800 dark:text-gray-100">Shipping Address</h3>
          <p className="text-sm text-slate-700 dark:text-gray-200">{order.shipping_name || "—"}</p>
          <p className="text-sm text-slate-500 dark:text-gray-400">
            {order.shipping_address || "—"}, {order.shipping_city || ""}
          </p>
        </div>

        {/* Actions */}
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={downloadInvoice}
            className="flex items-center gap-2 rounded-xl bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-indigo-700"
          >
            <IconDownload /> Download Invoice
          </button>
          <button
            type="button"
            onClick={() => void reorder()}
            disabled={reordering}
            className="flex items-center gap-2 rounded-xl border border-slate-200 dark:border-gray-700 px-4 py-2.5 text-sm font-semibold text-slate-700 dark:text-gray-200 transition hover:bg-slate-50 dark:hover:bg-gray-800 disabled:opacity-50"
          >
            <IconRefresh /> {reordering ? "Adding..." : "Re-order"}
          </button>
        </div>
        {actionMessage && (
          <p role="status" className="mt-3 rounded-xl border border-amber-200 dark:border-amber-500/30 bg-amber-50 dark:bg-amber-500/10 px-3 py-2 text-xs text-amber-800 dark:text-amber-200">
            {actionMessage}
          </p>
        )}
      </motion.div>
    </motion.div>
  );
}
