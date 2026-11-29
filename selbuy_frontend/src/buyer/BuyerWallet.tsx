import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router";
import { API_BASE } from "../lib/api";
import { motion, AnimatePresence } from "framer-motion";
import {
  ArrowDownToLine,
  CreditCard,
  Wallet,
  Search,
  ArrowUpRight,
  TrendingUp,
  Package,
  Clock,
  CheckCircle2,
  XCircle,
  Download,
  Calendar,
  ChevronDown,
  Sparkles,
  Receipt,
  Info,
  ArrowRight,
} from "lucide-react";

/* ============================================================
   BUYER WALLET — Professional Payment History
   ============================================================ */

type BuyerOrder = {
  id: string;
  status?: string;
  total_amount?: number | string;
  payment_method?: string;
  created_at?: string;
  items?: { title?: string; quantity?: number; price?: number | string }[];
};

type StatusFilter = "" | "pending" | "processing" | "delivered" | "cancelled";
type SortBy = "newest" | "oldest" | "amount_high" | "amount_low";

function formatPrice(value: number) {
  return `Rs. ${Number(value || 0).toLocaleString("en-PK")}`;
}

function formatDate(d?: string) {
  if (!d) return "—";
  return new Date(d).toLocaleDateString("en-PK", {
    day: "numeric",
    month: "short",
    year: "numeric",
  });
}

function formatDateTime(d?: string) {
  if (!d) return "—";
  return new Date(d).toLocaleString("en-PK", {
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

function statusMeta(status: string) {
  const s = status.toLowerCase();
  if (s === "delivered" || s === "completed")
    return {
      cls: "bg-emerald-50 dark:bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-500/30",
      dot: "bg-emerald-500",
      icon: CheckCircle2,
      label: "Delivered",
    };
  if (s === "cancelled" || s === "canceled" || s === "returned")
    return {
      cls: "bg-rose-50 dark:bg-rose-500/10 text-rose-700 dark:text-rose-300 border-rose-200 dark:border-rose-500/30",
      dot: "bg-rose-500",
      icon: XCircle,
      label: status,
    };
  if (s === "pending" || s === "confirmed")
    return {
      cls: "bg-amber-50 dark:bg-amber-500/10 text-amber-700 dark:text-amber-300 border-amber-200 dark:border-amber-500/30",
      dot: "bg-amber-500",
      icon: Clock,
      label: "Pending",
    };
  if (s === "processing" || s === "shipped")
    return {
      cls: "bg-blue-50 dark:bg-blue-500/10 text-blue-700 dark:text-blue-300 border-blue-200 dark:border-blue-500/30",
      dot: "bg-blue-500",
      icon: Package,
      label: "Processing",
    };
  return {
    cls: "bg-slate-50 dark:bg-gray-800 text-slate-700 dark:text-gray-200 border-slate-200 dark:border-gray-700",
    dot: "bg-slate-400",
    icon: Info,
    label: status || "Unknown",
  };
}

const STATUS_FILTERS: { id: StatusFilter; label: string }[] = [
  { id: "", label: "All" },
  { id: "pending", label: "Pending" },
  { id: "processing", label: "Processing" },
  { id: "delivered", label: "Delivered" },
  { id: "cancelled", label: "Cancelled" },
];

/* ============================================================
   MAIN
   ============================================================ */
export default function BuyerWallet() {
  const [orders, setOrders] = useState<BuyerOrder[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("");
  const [sortBy, setSortBy] = useState<SortBy>("newest");

  useEffect(() => {
    const token = localStorage.getItem("token");
    if (!token) {
      setError("Sign in to view your purchase and payment history.");
      setLoading(false);
      return;
    }

    const controller = new AbortController();
    const loadOrders = async () => {
      setLoading(true);
      setError("");
      try {
        const response = await fetch(`${API_BASE}/orders/my`, {
          headers: { Authorization: `Bearer ${token}`, Accept: "application/json" },
          signal: controller.signal,
        });
        const result = await response.json();
        if (!response.ok || !result.success) {
          throw new Error(result.message || "Unable to load payment history");
        }
        const records = result.orders || result.data;
        if (!Array.isArray(records)) throw new Error("The payment history response was invalid");
        setOrders(records);
      } catch (loadError) {
        if (controller.signal.aborted) return;
        setError(loadError instanceof Error ? loadError.message : "Unable to load payment history");
      } finally {
        if (!controller.signal.aborted) setLoading(false);
      }
    };

    void loadOrders();
    return () => controller.abort();
  }, []);

  /* -------------------- Stats -------------------- */
  const totals = useMemo(
    () => ({
      orderCount: orders.length,
      orderValue: orders.reduce(
        (sum, order) => sum + Number(order.total_amount || 0),
        0
      ),
      openOrders: orders.filter((order) =>
        ["pending", "confirmed", "processing", "shipped"].includes(
          (order.status || "").toLowerCase()
        )
      ).length,
      avgOrder:
        orders.length > 0
          ? orders.reduce(
              (sum, order) => sum + Number(order.total_amount || 0),
              0
            ) / orders.length
          : 0,
    }),
    [orders]
  );

  /* -------------------- Filtered + Sorted -------------------- */
  const filtered = useMemo(() => {
    let list = [...orders];

    if (search.trim()) {
      const q = search.trim().toLowerCase();
      list = list.filter(
        (o) =>
          String(o.id || "").toLowerCase().includes(q) ||
          String(o.payment_method || "").toLowerCase().includes(q) ||
          (o.items || []).some((it) =>
            String(it.title || "").toLowerCase().includes(q)
          )
      );
    }

    if (statusFilter) {
      list = list.filter((o) => {
        const s = (o.status || "").toLowerCase();
        if (statusFilter === "pending")
          return ["pending", "confirmed"].includes(s);
        if (statusFilter === "processing")
          return ["processing", "shipped"].includes(s);
        if (statusFilter === "delivered")
          return ["delivered", "completed"].includes(s);
        if (statusFilter === "cancelled")
          return ["cancelled", "canceled", "returned"].includes(s);
        return true;
      });
    }

    switch (sortBy) {
      case "oldest":
        list.sort(
          (a, b) =>
            new Date(a.created_at || 0).getTime() -
            new Date(b.created_at || 0).getTime()
        );
        break;
      case "amount_high":
        list.sort(
          (a, b) =>
            Number(b.total_amount || 0) - Number(a.total_amount || 0)
        );
        break;
      case "amount_low":
        list.sort(
          (a, b) =>
            Number(a.total_amount || 0) - Number(b.total_amount || 0)
        );
        break;
      case "newest":
      default:
        list.sort(
          (a, b) =>
            new Date(b.created_at || 0).getTime() -
            new Date(a.created_at || 0).getTime()
        );
    }

    return list;
  }, [orders, search, statusFilter, sortBy]);

  const hasNoToken =
    typeof window !== "undefined" && !localStorage.getItem("token");

  return (
    <div className="min-h-screen bg-white dark:bg-gradient-to-br dark:from-gray-950 dark:via-gray-950 dark:to-gray-900 text-slate-900 dark:text-white">
      {/* Ambient background */}
      <div className="pointer-events-none fixed inset-0 overflow-hidden">
        <div className="absolute hidden dark:block -left-40 -top-40 h-[500px] w-[500px] rounded-full bg-indigo-200/15 blur-[140px]" />
        <div className="absolute hidden dark:block -right-40 top-1/3 h-[500px] w-[500px] rounded-full bg-blue-200/10 blur-[140px]" />
      </div>

      <main className="relative mx-auto w-full max-w-6xl space-y-6 px-4 py-8 sm:px-6 lg:px-8">
        {/* Header */}
        <header className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <div className="mb-2 flex items-center gap-2">
              <span className="inline-flex items-center gap-1.5 rounded-full border border-indigo-200 dark:border-indigo-500/30 bg-indigo-50 dark:bg-indigo-500/10 px-3 py-1 text-[10px] font-semibold uppercase tracking-widest text-indigo-600 dark:text-indigo-400">
                <Sparkles size={11} /> Account · Wallet
              </span>
            </div>
            <h1 className="text-3xl font-bold tracking-tight text-slate-900 dark:text-white sm:text-4xl">
              Purchases &amp; Payments
            </h1>
            <p className="mt-1 text-sm text-slate-500 dark:text-gray-400">
              Your order totals and payment methods recorded at checkout.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Link
              to="/buyer/orders"
              className="inline-flex items-center gap-2 rounded-xl border border-slate-200 dark:border-gray-700 bg-white dark:bg-gray-900 px-4 py-2.5 text-sm font-medium text-slate-700 dark:text-gray-200 shadow-sm transition hover:bg-slate-50 dark:hover:bg-gray-800"
            >
              <ArrowDownToLine size={16} />
              View Orders
            </Link>
            <button
              type="button"
              className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-indigo-600 to-blue-600 px-4 py-2.5 text-sm font-semibold text-white shadow-lg shadow-indigo-200 dark:shadow-none transition hover:shadow-indigo-300"
            >
              <Download size={16} />
              Export
            </button>
          </div>
        </header>

        {/* Info banner */}
        <div className="flex items-start gap-3 rounded-2xl border border-blue-200 dark:border-blue-500/30 bg-blue-50/80 dark:bg-blue-500/10 p-4 text-sm text-blue-800 dark:text-blue-200 backdrop-blur-sm">
          <Wallet size={18} className="mt-0.5 shrink-0" />
          <p className="text-[13px] leading-relaxed">
            Selbuy records order payment methods (cash on delivery, cards, wallets) but does not maintain a separate stored wallet balance. All transactions appear here.
          </p>
        </div>

        {/* Error */}
        <AnimatePresence>
          {error && (
            <motion.div
              initial={{ opacity: 0, y: -10 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -10 }}
              role="alert"
              className="flex items-center gap-3 rounded-2xl border border-rose-200 dark:border-rose-500/30 bg-rose-50/80 dark:bg-rose-500/10 px-4 py-3 text-sm text-rose-700 dark:text-rose-300 shadow-sm backdrop-blur-sm"
            >
              <XCircle size={18} className="shrink-0" />
              <span>
                {error}
                {hasNoToken && (
                  <Link
                    to="/signin"
                    className="ml-2 font-semibold underline hover:no-underline"
                  >
                    Sign in
                  </Link>
                )}
              </span>
            </motion.div>
          )}
        </AnimatePresence>

        {/* Stats Cards */}
        <section
          className="grid grid-cols-2 gap-3 sm:grid-cols-4"
          aria-label="Purchase summary"
        >
          {[
            {
              label: "Total Orders",
              value: totals.orderCount,
              icon: Receipt,
              gradient: "from-indigo-500 to-blue-500",
              bg: "bg-indigo-50 dark:bg-indigo-500/10",
              border: "border-indigo-200 dark:border-indigo-500/30",
            },
            {
              label: "Total Value",
              value: loading ? "—" : formatPrice(totals.orderValue),
              icon: Wallet,
              gradient: "from-emerald-500 to-teal-500",
              bg: "bg-emerald-50 dark:bg-emerald-500/10",
              border: "border-emerald-200 dark:border-emerald-500/30",
            },
            {
              label: "In Progress",
              value: totals.openOrders,
              icon: Clock,
              gradient: "from-amber-500 to-orange-500",
              bg: "bg-amber-50 dark:bg-amber-500/10",
              border: "border-amber-200 dark:border-amber-500/30",
            },
            {
              label: "Avg. Order",
              value: loading ? "—" : formatPrice(Math.round(totals.avgOrder)),
              icon: TrendingUp,
              gradient: "from-purple-500 to-pink-500",
              bg: "bg-purple-50 dark:bg-purple-500/10",
              border: "border-purple-200 dark:border-purple-500/30",
            },
          ].map((card, idx) => {
            const Icon = card.icon;
            return (
              <motion.article
                key={card.label}
                initial={{ opacity: 0, y: 16 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ delay: idx * 0.06 }}
                whileHover={{ y: -3, scale: 1.01 }}
                className={`group relative overflow-hidden rounded-2xl border ${card.border} ${card.bg} p-4 shadow-sm`}
              >
                <div
                  className={`absolute inset-x-0 top-0 h-px bg-gradient-to-r ${card.gradient} opacity-60`}
                />
                <div className="flex items-center justify-between">
                  <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-gray-400">
                    {card.label}
                  </p>
                  <span
                    className={`flex h-7 w-7 items-center justify-center rounded-lg bg-gradient-to-br ${card.gradient} text-white shadow-sm`}
                  >
                    <Icon size={14} />
                  </span>
                </div>
                <p className="mt-3 text-xl font-bold text-slate-900 dark:text-white">
                  {loading ? (
                    <span className="inline-block h-5 w-20 animate-pulse rounded bg-slate-200 dark:bg-gray-700" />
                  ) : (
                    card.value
                  )}
                </p>
              </motion.article>
            );
          })}
        </section>

        {/* Payment History */}
        <section className="overflow-hidden rounded-2xl border border-slate-200 dark:border-gray-700 bg-white dark:bg-gray-900 shadow-sm">
          {/* Header */}
          <div className="flex flex-col gap-3 border-b border-slate-100 dark:border-gray-800 p-5 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <h2 className="flex items-center gap-2 text-base font-semibold text-slate-900 dark:text-white">
                <Receipt size={16} className="text-indigo-500" />
                Payment History
              </h2>
              <p className="mt-0.5 text-xs text-slate-500 dark:text-gray-400">
                {filtered.length} of {orders.length} transactions
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <div className="relative min-w-[180px] flex-1 sm:flex-initial">
                <Search
                  size={14}
                  className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 dark:text-gray-500"
                />
                <input
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search orders..."
                  className="h-9 w-full rounded-lg border border-slate-200 dark:border-gray-700 bg-slate-50 dark:bg-gray-800 pl-9 pr-3 text-xs text-slate-800 dark:text-gray-100 placeholder-slate-400 dark:placeholder-gray-500 outline-none transition focus:border-indigo-300 dark:focus:border-indigo-500/50 focus:bg-white dark:focus:bg-gray-800 focus:ring-2 focus:ring-indigo-100 dark:focus:ring-indigo-500/30"
                />
              </div>

              <div className="relative">
                <select
                  value={sortBy}
                  onChange={(e) => setSortBy(e.target.value as SortBy)}
                  aria-label="Sort orders"
                  className="h-9 appearance-none rounded-lg border border-slate-200 dark:border-gray-700 bg-slate-50 dark:bg-gray-800 pl-3 pr-8 text-xs font-medium text-slate-700 dark:text-gray-200 outline-none transition focus:border-indigo-300 dark:focus:border-indigo-500/50 focus:bg-white dark:focus:bg-gray-800"
                >
                  <option value="newest">Newest</option>
                  <option value="oldest">Oldest</option>
                  <option value="amount_high">Amount: High</option>
                  <option value="amount_low">Amount: Low</option>
                </select>
                <ChevronDown
                  size={14}
                  className="pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 dark:text-gray-500"
                />
              </div>
            </div>
          </div>

          {/* Status chips */}
          <div className="flex flex-wrap gap-1.5 border-b border-slate-100 dark:border-gray-800 px-5 py-3">
            {STATUS_FILTERS.map((f) => (
              <button
                key={f.id || "all"}
                onClick={() => setStatusFilter(f.id)}
                className={`rounded-full px-3 py-1 text-[11px] font-semibold transition ${
                  statusFilter === f.id
                    ? "bg-gradient-to-r from-indigo-600 to-blue-600 text-white shadow-sm"
                    : "bg-slate-100 dark:bg-gray-800 text-slate-600 dark:text-gray-300 hover:bg-slate-200"
                }`}
              >
                {f.label}
              </button>
            ))}
          </div>

          {/* Loading state */}
          {loading ? (
            <div className="space-y-3 p-5" aria-label="Loading payment history">
              {[0, 1, 2, 3].map((item) => (
                <div
                  key={item}
                  className="flex animate-pulse items-center gap-4 rounded-xl border border-slate-100 dark:border-gray-800 p-4"
                >
                  <div className="h-10 w-10 rounded-lg bg-slate-100 dark:bg-gray-800" />
                  <div className="flex-1 space-y-2">
                    <div className="h-3 w-1/3 rounded bg-slate-100 dark:bg-gray-800" />
                    <div className="h-2.5 w-2/3 rounded bg-slate-100 dark:bg-gray-800" />
                  </div>
                  <div className="h-6 w-20 rounded-full bg-slate-100 dark:bg-gray-800" />
                  <div className="h-4 w-24 rounded bg-slate-100 dark:bg-gray-800" />
                </div>
              ))}
            </div>
          ) : error ? null : orders.length === 0 ? (
            /* Empty state */
            <div className="flex flex-col items-center justify-center py-16 text-center">
              <div className="mb-4 flex h-16 w-16 items-center justify-center rounded-2xl border border-slate-200 dark:border-gray-700 bg-slate-50 dark:bg-gray-800 shadow-sm">
                <CreditCard className="text-slate-300" size={28} />
              </div>
              <p className="text-base font-semibold text-slate-800 dark:text-gray-100">
                No purchases recorded yet
              </p>
              <p className="mt-1 text-sm text-slate-500 dark:text-gray-400">
                Your completed orders will appear here
              </p>
              <Link
                to="/buyer/browse"
                className="mt-4 inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-indigo-600 to-blue-600 px-4 py-2.5 text-sm font-semibold text-white shadow-md shadow-indigo-200 dark:shadow-none transition hover:shadow-indigo-300"
              >
                Browse Products
                <ArrowRight size={14} />
              </Link>
            </div>
          ) : filtered.length === 0 ? (
            /* No match */
            <div className="flex flex-col items-center justify-center py-16 text-center">
              <div className="mb-3 flex h-14 w-14 items-center justify-center rounded-2xl border border-slate-200 dark:border-gray-700 bg-slate-50 dark:bg-gray-800">
                <Search className="text-slate-400 dark:text-gray-500" size={22} />
              </div>
              <p className="text-sm font-medium text-slate-700 dark:text-gray-200">
                No matching transactions
              </p>
              <p className="mt-1 text-xs text-slate-400 dark:text-gray-500">
                Try adjusting your search or filters
              </p>
              <button
                onClick={() => {
                  setSearch("");
                  setStatusFilter("");
                }}
                className="mt-3 text-xs font-semibold text-indigo-600 dark:text-indigo-400 hover:underline"
              >
                Clear filters
              </button>
            </div>
          ) : (
            /* Table */
            <div>
              {/* Desktop table header */}
              <div className="hidden grid-cols-[1fr_140px_120px_140px_120px] gap-4 border-b border-slate-100 dark:border-gray-800 bg-slate-50/60 dark:bg-gray-800/60 px-5 py-2.5 text-[10px] font-semibold uppercase tracking-wider text-slate-500 dark:text-gray-400 lg:grid">
                <span>Order</span>
                <span>Date</span>
                <span>Method</span>
                <span>Status</span>
                <span className="text-right">Amount</span>
              </div>

              <div className="divide-y divide-slate-100 dark:divide-gray-800">
                {filtered.map((order, idx) => {
                  const status = order.status || "Unknown";
                  const meta = statusMeta(status);
                  const StatusIcon = meta.icon;
                  const itemsList = Array.isArray(order.items)
                    ? order.items.map((it) => it.title || "Item").join(", ")
                    : "Order items unavailable";

                  return (
                    <motion.article
                      key={order.id}
                      initial={{ opacity: 0, y: 6 }}
                      animate={{ opacity: 1, y: 0 }}
                      transition={{ delay: idx * 0.02 }}
                      className="group grid grid-cols-1 gap-3 px-5 py-4 transition hover:bg-slate-50/50 lg:grid-cols-[1fr_140px_120px_140px_120px] lg:items-center lg:gap-4"
                    >
                      {/* Order info */}
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <span className="flex h-8 w-8 flex-shrink-0 items-center justify-center rounded-lg bg-indigo-50 dark:bg-indigo-500/10 text-indigo-600 dark:text-indigo-400">
                            <Receipt size={14} />
                          </span>
                          <div className="min-w-0">
                            <p className="truncate text-sm font-semibold text-slate-900 dark:text-white">
                              Order #{order.id.slice(0, 8)}
                            </p>
                            <p className="truncate text-[11px] text-slate-500 dark:text-gray-400">
                              {itemsList}
                            </p>
                          </div>
                        </div>
                      </div>

                      {/* Date */}
                      <div className="flex items-center gap-1.5 text-xs text-slate-600 dark:text-gray-300 lg:block">
                        <Calendar size={12} className="text-slate-400 dark:text-gray-500 lg:hidden" />
                        <span className="lg:hidden">Date: </span>
                        <time className="truncate" dateTime={order.created_at} title={formatDateTime(order.created_at)}>
                          {formatDate(order.created_at)}
                        </time>
                      </div>

                      {/* Payment method */}
                      <div className="flex items-center gap-1.5 text-xs text-slate-600 dark:text-gray-300 lg:block">
                        <CreditCard size={12} className="text-slate-400 dark:text-gray-500 lg:hidden" />
                        <span className="capitalize">
                          {order.payment_method || "—"}
                        </span>
                      </div>

                      {/* Status */}
                      <div>
                        <span
                          className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-semibold capitalize ${meta.cls}`}
                        >
                          <StatusIcon size={11} />
                          {meta.label}
                        </span>
                      </div>

                      {/* Amount */}
                      <div className="flex items-center justify-between lg:block lg:text-right">
                        <span className="text-[10px] text-slate-400 dark:text-gray-500 lg:hidden">
                          Amount
                        </span>
                        <div className="flex items-center gap-2 lg:justify-end">
                          <p className="text-sm font-bold text-slate-900 dark:text-white">
                            {formatPrice(Number(order.total_amount || 0))}
                          </p>
                          <Link
                            to="/buyer/orders"
                            className="flex h-7 w-7 items-center justify-center rounded-lg border border-slate-200 dark:border-gray-700 text-slate-400 dark:text-gray-500 opacity-0 transition hover:border-indigo-200 dark:hover:border-indigo-500/50 hover:bg-indigo-50 dark:hover:bg-indigo-500/10 hover:text-indigo-600 group-hover:opacity-100"
                            aria-label="View order"
                          >
                            <ArrowUpRight size={12} />
                          </Link>
                        </div>
                      </div>
                    </motion.article>
                  );
                })}
              </div>

              {/* Footer summary */}
              <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 dark:border-gray-800 bg-slate-50/60 dark:bg-gray-800/60 px-5 py-3 text-xs">
                <span className="text-slate-500 dark:text-gray-400">
                  Showing{" "}
                  <span className="font-semibold text-slate-700 dark:text-gray-200">
                    {filtered.length}
                  </span>{" "}
                  of{" "}
                  <span className="font-semibold text-slate-700 dark:text-gray-200">
                    {orders.length}
                  </span>{" "}
                  transactions
                </span>
                <span className="font-semibold text-slate-700 dark:text-gray-200">
                  Filtered Total:{" "}
                  <span className="text-indigo-600 dark:text-indigo-400">
                    {formatPrice(
                      filtered.reduce(
                        (s, o) => s + Number(o.total_amount || 0),
                        0
                      )
                    )}
                  </span>
                </span>
              </div>
            </div>
          )}
        </section>

        {/* Footer note */}
        <div className="flex items-start gap-2 rounded-xl border border-slate-200 dark:border-gray-700 bg-white/60 dark:bg-gray-900/60 p-3 text-[11px] text-slate-500 dark:text-gray-400 backdrop-blur-sm">
          <Info size={13} className="mt-0.5 shrink-0 text-slate-400 dark:text-gray-500" />
          <p>
            Payment history reflects all orders placed on your account. For
            detailed tracking and refunds, visit the{" "}
            <Link
              to="/buyer/orders"
              className="font-semibold text-indigo-600 dark:text-indigo-400 hover:underline"
            >
              Orders page
            </Link>
            .
          </p>
        </div>
      </main>
    </div>
  );
}
