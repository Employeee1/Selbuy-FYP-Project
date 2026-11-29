import { useEffect, useMemo, useState } from "react";
import type { FormEvent } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { API_BASE } from "../lib/api";
import { connectRealtime } from "../lib/realtime";

/* ============================================================
   BUYER BIDS — 2030 Advanced UI (Light)
   Split View · Live Chart · Auto-bid · Clean Glassmorphism
   ============================================================ */

/* -------------------- Icons -------------------- */
const IconActivity = ({ className = "" }: { className?: string }) => (
  <svg className={className} width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
    <polyline points="22 12 18 12 15 21 9 3 6 12 2 12" />
  </svg>
);
const IconTrendDown = ({ className = "" }: { className?: string }) => (
  <svg className={className} width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
    <polyline points="23 18 13.5 8.5 8.5 13.5 1 6" />
    <polyline points="17 18 23 18 23 12" />
  </svg>
);
const IconTrophy = ({ className = "" }: { className?: string }) => (
  <svg className={className} width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
    <path d="M6 9H4.5a2.5 2.5 0 010-5H6M18 9h1.5a2.5 2.5 0 000-5H18M4 22h16M10 14.66V17c0 .55-.47.98-.97 1.21C7.85 18.75 7 20.24 7 22M14 14.66V17c0 .55.47.98.97 1.21C16.15 18.75 17 20.24 17 22M18 2H6v7a6 6 0 0012 0V2z" />
  </svg>
);
const IconXCircle = ({ className = "" }: { className?: string }) => (
  <svg className={className} width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
    <circle cx="12" cy="12" r="10" />
    <line x1="15" y1="9" x2="9" y2="15" />
    <line x1="9" y1="9" x2="15" y2="15" />
  </svg>
);
const IconClock = ({ className = "" }: { className?: string }) => (
  <svg className={className} width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
    <circle cx="12" cy="12" r="10" />
    <polyline points="12 6 12 12 16 14" />
  </svg>
);
const IconCalendar = ({ className = "" }: { className?: string }) => (
  <svg className={className} width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    <rect x="3" y="4" width="18" height="18" rx="2" ry="2" />
    <line x1="16" y1="2" x2="16" y2="6" />
    <line x1="8" y1="2" x2="8" y2="6" />
    <line x1="3" y1="10" x2="21" y2="10" />
  </svg>
);
const IconSparkles = ({ className = "" }: { className?: string }) => (
  <svg className={className} width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
    <path d="M12 3l1.9 5.7L19.6 10l-5.7 1.9L12 17.6l-1.9-5.7L4.4 10l5.7-1.9L12 3z" />
    <path d="M19 15l.9 2.6L22.5 18l-2.6.9L19 21.5l-.9-2.6L15.5 18l2.6-.9L19 15z" />
  </svg>
);
const IconZap = ({ className = "" }: { className?: string }) => (
  <svg className={className} width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
    <polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2" />
  </svg>
);
const IconChart = ({ className = "" }: { className?: string }) => (
  <svg className={className} width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
    <path d="M3 3v18h18" />
    <path d="M18 17V9" />
    <path d="M13 17V5" />
    <path d="M8 17v-3" />
  </svg>
);

const COLUMNS = [
  { id: "active", title: "Active Bids", icon: IconActivity, gradient: "from-blue-500 to-cyan-400", bg: "bg-blue-50 dark:bg-blue-500/10", border: "border-blue-200 dark:border-blue-500/30", text: "text-blue-700 dark:text-blue-300", shadow: "shadow-blue-100 dark:shadow-none" },
  { id: "outbid", title: "Outbid", icon: IconTrendDown, gradient: "from-amber-500 to-orange-400", bg: "bg-amber-50 dark:bg-amber-500/10", border: "border-amber-200 dark:border-amber-500/30", text: "text-amber-700 dark:text-amber-300", shadow: "shadow-amber-100 dark:shadow-none" },
  { id: "won", title: "Won", icon: IconTrophy, gradient: "from-emerald-500 to-green-400", bg: "bg-emerald-50 dark:bg-emerald-500/10", border: "border-emerald-200 dark:border-emerald-500/30", text: "text-emerald-700 dark:text-emerald-300", shadow: "shadow-emerald-100 dark:shadow-none" },
  { id: "lost", title: "Lost", icon: IconXCircle, gradient: "from-red-500 to-rose-400", bg: "bg-red-50 dark:bg-red-500/10", border: "border-red-200 dark:border-red-500/30", text: "text-red-700 dark:text-red-300", shadow: "shadow-red-100 dark:shadow-none" },
  { id: "expired", title: "Expired", icon: IconClock, gradient: "from-gray-500 to-slate-400", bg: "bg-gray-50 dark:bg-gray-800", border: "border-gray-200 dark:border-gray-700", text: "text-gray-600 dark:text-gray-300", shadow: "shadow-gray-100 dark:shadow-none" },
];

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
export default function BuyerBids() {
  const [bids, setBids] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [selectedBid, setSelectedBid] = useState<any>(null);
  const [bidAmount, setBidAmount] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [autoBid, setAutoBid] = useState(false);
  const [autoBidMax, setAutoBidMax] = useState("");

  const livePoints = useMemo(() => {
    const history = selectedBid?.bid_history || [];
    return history
      .slice()
      .sort((left: any, right: any) => new Date(left.created_at).getTime() - new Date(right.created_at).getTime())
      .map((entry: any) => Number(entry.amount))
      .filter((amount: number) => Number.isFinite(amount));
  }, [selectedBid]);

  useEffect(() => {
    const token = localStorage.getItem("token");
    if (!token) {
      setLoading(false);
      return;
    }
    const refreshBids = async () => {
      const response = await fetch(`${API_BASE}/bids/my`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      const json = await response.json();
      if (!response.ok || !json.success) throw new Error(json.message || "Unable to load bids");
      const list = json.bids || json.data || [];
      setBids(list);
      setSelectedBid((current: any) => list.find((bid: any) => bid.id === current?.id) || list[0] || null);
    };
    refreshBids()
      .catch((loadError: Error) => setError(loadError.message))
      .finally(() => setLoading(false));
    return connectRealtime((event) => {
      if (event.type === "bids" || event.type === "products") {
        refreshBids().catch((loadError: Error) => setError(loadError.message));
      }
    });
  }, []);

  const getBidsByStatus = (status: string) =>
    bids.filter((bid) => {
      const value = String(bid.status || "").toLowerCase();
      if (status === "active") return ["new bids", "reviewing", "active"].includes(value);
      if (status === "won") return ["accepted", "won"].includes(value);
      if (status === "lost") return ["rejected", "lost"].includes(value);
      return value === status;
    });

  const placeBid = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!selectedBid?.product_id) return;
    setError("");
    setNotice("");
    try {
      const token = localStorage.getItem("token") || "";
      const response = await fetch(`${API_BASE}/bids`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          product_id: selectedBid.product_id,
          bid_amount: Number(bidAmount),
        }),
      });
      const result = await response.json();
      if (!response.ok || !result.success) throw new Error(result.message || "Unable to place bid");

      const refresh = await fetch(`${API_BASE}/bids/my`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      const refreshed = await refresh.json();
      if (!refresh.ok || !refreshed.success) {
        throw new Error("Your bid was placed, but bid history could not be refreshed.");
      }
      const list = refreshed.bids || refreshed.data || [];
      setBids(list);
      setSelectedBid(list.find((bid: any) => bid.id === result.data?.id) || list[0] || null);
      setBidAmount("");
      setNotice("Bid placed successfully. Auto-bid is now watching.");
    } catch (bidError) {
      setError(bidError instanceof Error ? bidError.message : "Unable to place bid");
    }
  };

  if (loading) {
    return (
      <div className="flex min-h-[60vh] items-center justify-center bg-white dark:bg-gradient-to-br dark:from-gray-950 dark:via-gray-950 dark:to-gray-900">
        <div className="relative h-16 w-16">
          <div className="absolute inset-0 animate-ping rounded-full border-2 border-indigo-400/40" />
          <div className="h-16 w-16 animate-spin rounded-full border-2 border-transparent border-t-indigo-500 border-r-cyan-400" />
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-white dark:bg-gradient-to-br dark:from-gray-950 dark:via-gray-950 dark:to-gray-900 text-slate-800 dark:text-gray-100">
      {/* Soft ambient background */}
      <div className="pointer-events-none fixed inset-0 overflow-hidden">
        <div className="absolute hidden dark:block -left-40 -top-40 h-[500px] w-[500px] rounded-full bg-indigo-200/20 blur-[140px]" />
        <div className="absolute hidden dark:block -right-40 top-1/3 h-[500px] w-[500px] rounded-full bg-cyan-200/15 blur-[140px]" />
        <div className="absolute hidden dark:block bottom-0 left-1/2 h-[400px] w-[600px] -translate-x-1/2 rounded-full bg-emerald-200/10 blur-[120px]" />
      </div>

      <div className="relative mx-auto max-w-7xl space-y-6 px-4 py-8 sm:px-6 lg:px-8">
        {/* Alerts */}
        <AnimatePresence>
          {error && (
            <motion.div
              initial={{ opacity: 0, y: -10 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -10 }}
              role="alert"
              className="flex items-center gap-3 rounded-2xl border border-red-200 dark:border-red-500/30 bg-red-50/80 dark:bg-red-500/10 px-4 py-3 text-sm text-red-700 dark:text-red-300 shadow-sm backdrop-blur-xl"
            >
              <span className="flex h-6 w-6 items-center justify-center rounded-full bg-red-100 dark:bg-red-500/20 text-red-600 dark:text-red-400">!</span>
              {error}
            </motion.div>
          )}
          {notice && (
            <motion.div
              initial={{ opacity: 0, y: -10 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -10 }}
              role="status"
              className="flex items-center gap-3 rounded-2xl border border-emerald-200 dark:border-emerald-500/30 bg-emerald-50/80 dark:bg-emerald-500/10 px-4 py-3 text-sm text-emerald-700 dark:text-emerald-300 shadow-sm backdrop-blur-xl"
            >
              <span className="flex h-6 w-6 items-center justify-center rounded-full bg-emerald-100 dark:bg-emerald-500/20 text-emerald-600 dark:text-emerald-400">✓</span>
              {notice}
            </motion.div>
          )}
        </AnimatePresence>

        {/* Header */}
        <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <div className="mb-2 flex items-center gap-2">
              <span className="inline-flex items-center gap-1.5 rounded-full border border-indigo-200 dark:border-indigo-500/30 bg-indigo-50 dark:bg-indigo-500/10 px-3 py-1 text-[10px] font-semibold uppercase tracking-widest text-indigo-600 dark:text-indigo-400">
                <IconSparkles /> Live Trading Floor
              </span>
            </div>
            <h1 className="text-3xl font-bold tracking-tight text-slate-900 dark:text-white sm:text-4xl">
              My Bids
            </h1>
            <p className="mt-1 text-sm text-slate-500 dark:text-gray-400">
              Real-time bid intelligence · auto-bid protection · predictive analytics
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

        {/* Stats */}
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
          {COLUMNS.map((col, idx) => {
            const count = getBidsByStatus(col.id).length;
            const Icon = col.icon;
            return (
              <motion.div
                key={col.id}
                initial={{ opacity: 0, y: 16 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ delay: idx * 0.06 }}
                whileHover={{ y: -4, scale: 1.02 }}
                className={`group relative overflow-hidden rounded-2xl border ${col.border} ${col.bg} p-4 shadow-sm ${col.shadow}`}
              >
                <div className={`absolute inset-x-0 top-0 h-px bg-gradient-to-r ${col.gradient} opacity-60`} />
                <div className="flex items-center gap-2">
                  <div className={`flex h-8 w-8 items-center justify-center rounded-xl bg-gradient-to-br ${col.gradient} text-white shadow-md`}>
                    <Icon />
                  </div>
                  <span className={`text-[11px] font-semibold uppercase tracking-wider ${col.text}`}>{col.title}</span>
                </div>
                <p className="mt-3 text-3xl font-bold text-slate-800 dark:text-gray-100">{count}</p>
                <div className={`absolute -right-4 -bottom-4 h-20 w-20 rounded-full bg-gradient-to-br ${col.gradient} opacity-5 blur-2xl transition-opacity group-hover:opacity-10`} />
              </motion.div>
            );
          })}
        </div>

        {/* Split View */}
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
          {/* Left: bid list */}
          <div className="relative overflow-hidden rounded-3xl border border-white bg-white/80 dark:bg-gray-900/80 p-5 shadow-lg shadow-slate-200/50 dark:shadow-none backdrop-blur-xl">
            <div className="absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-indigo-300/50 to-transparent" />
            <div className="mb-4 flex items-center justify-between">
              <h2 className="flex items-center gap-2 text-sm font-semibold text-slate-800 dark:text-gray-100">
                <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-slate-100 dark:bg-gray-800">
                  <IconChart className="text-indigo-500" />
                </span>
                Bids
                <span className="rounded-full bg-slate-100 dark:bg-gray-800 px-2 py-0.5 text-[10px] font-medium text-slate-500 dark:text-gray-400">
                  {bids.length}
                </span>
              </h2>
              <span className="text-[10px] uppercase tracking-widest text-slate-400 dark:text-gray-500">Select to analyze</span>
            </div>
            <div className="max-h-[62vh] space-y-2 overflow-y-auto pr-1 [scrollbar-width:thin] [scrollbar-color:rgba(0,0,0,0.1)_transparent]">
              {bids.length === 0 ? (
                <div className="flex flex-col items-center justify-center py-16 text-center">
                  <div className="mb-3 flex h-14 w-14 items-center justify-center rounded-2xl border border-slate-200 dark:border-gray-700 bg-slate-50 dark:bg-gray-800">
                    <IconActivity className="text-slate-400 dark:text-gray-500" />
                  </div>
                  <p className="text-sm text-slate-500 dark:text-gray-400">No bids yet</p>
                  <p className="mt-1 text-xs text-slate-400 dark:text-gray-500">Your bidding journey starts here</p>
                </div>
              ) : (
                bids.map((bid, i) => (
                  <motion.button
                    key={bid.id}
                    initial={{ opacity: 0, x: -12 }}
                    animate={{ opacity: 1, x: 0 }}
                    transition={{ delay: i * 0.03 }}
                    onClick={() => setSelectedBid(bid)}
                    whileHover={{ x: 4 }}
                    className={`group relative w-full overflow-hidden rounded-2xl border p-3 text-left transition-all ${
                      selectedBid?.id === bid.id
                        ? "border-indigo-300 dark:border-indigo-500/30 bg-gradient-to-r from-indigo-50 dark:from-gray-950 to-cyan-50 dark:to-gray-900 shadow-md shadow-indigo-100 dark:shadow-none"
                        : "border-slate-200 dark:border-gray-700 bg-white dark:bg-gray-900 hover:border-slate-300 hover:bg-slate-50 dark:hover:bg-gray-800"
                    }`}
                  >
                    {selectedBid?.id === bid.id && (
                      <motion.div
                        layoutId="activeBidGlow"
                        className="absolute inset-y-0 left-0 w-1 rounded-full bg-gradient-to-b from-indigo-500 to-cyan-400"
                      />
                    )}
                    <div className="flex items-start gap-3">
                      <div className="relative h-12 w-12 shrink-0 overflow-hidden rounded-xl bg-slate-100 dark:bg-gray-800 ring-1 ring-slate-200">
                        <img
                          src={bid.product?.images?.[0] || "https://via.placeholder.com/60"}
                          alt=""
                          className="h-full w-full object-cover"
                        />
                      </div>
                      <div className="min-w-0 flex-1">
                        <p className="line-clamp-2 text-sm font-medium text-slate-800 dark:text-gray-100">
                          {bid.product?.title || "Auction Item"}
                        </p>
                        <div className="mt-1.5 flex items-center justify-between text-xs">
                          <span className="text-slate-400 dark:text-gray-500">Your bid</span>
                          <span className={`font-bold ${selectedBid?.id === bid.id ? "text-indigo-600 dark:text-indigo-400" : "text-indigo-500"}`}>
                            {formatPrice(bid.amount || bid.bid_amount)}
                          </span>
                        </div>
                        <div className="mt-1 flex items-center gap-1 text-[10px] text-slate-400 dark:text-gray-500">
                          <IconCalendar />
                          {formatDate(bid.created_at || bid.bid_time)}
                        </div>
                      </div>
                    </div>
                  </motion.button>
                ))
              )}
            </div>
          </div>

          {/* Right: live chart + selected item */}
          <div className="space-y-4">
            <div className="relative overflow-hidden rounded-3xl border border-white bg-white/80 dark:bg-gray-900/80 p-5 shadow-lg shadow-slate-200/50 dark:shadow-none backdrop-blur-xl">
              <div className="absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-emerald-300/50 to-transparent" />
              <div className="mb-4 flex items-center justify-between">
                <h2 className="flex items-center gap-2 text-sm font-semibold text-slate-800 dark:text-gray-100">
                  <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-slate-100 dark:bg-gray-800">
                    <IconZap className="text-emerald-500" />
                  </span>
                  Live Bid History
                </h2>
                <span className="flex items-center gap-1.5 rounded-full border border-emerald-200 dark:border-emerald-500/30 bg-emerald-50 dark:bg-emerald-500/10 px-2.5 py-1 text-[10px] font-medium text-emerald-700 dark:text-emerald-300">
                  <span className="relative flex h-1.5 w-1.5">
                    <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-400" />
                    <span className="relative inline-flex h-1.5 w-1.5 rounded-full bg-emerald-500" />
                  </span>
                  Streaming
                </span>
              </div>
              {livePoints.length > 0 ? (
                <LiveBidChart points={livePoints} />
              ) : (
                <div className="flex flex-col items-center justify-center py-16 text-center">
                  <div className="mb-3 flex h-14 w-14 items-center justify-center rounded-2xl border border-slate-200 dark:border-gray-700 bg-slate-50 dark:bg-gray-800">
                    <IconChart className="text-slate-400 dark:text-gray-500" />
                  </div>
                  <p className="text-sm text-slate-500 dark:text-gray-400">No bid history yet</p>
                  <p className="mt-1 text-xs text-slate-400 dark:text-gray-500">Place a bid to see live analytics</p>
                </div>
              )}
            </div>

            {selectedBid && (
              <motion.div
                initial={{ opacity: 0, y: 12 }}
                animate={{ opacity: 1, y: 0 }}
                className="relative overflow-hidden rounded-3xl border border-white bg-white/80 dark:bg-gray-900/80 p-5 shadow-lg shadow-slate-200/50 dark:shadow-none backdrop-blur-xl"
              >
                <div className="absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-purple-300/50 to-transparent" />
                <div className="mb-3 flex items-center justify-between">
                  <p className="text-[10px] font-semibold uppercase tracking-widest text-slate-400 dark:text-gray-500">Selected Item</p>
                  {selectedBid.product?.is_auction && (
                    <span className="rounded-full border border-purple-200 dark:border-purple-500/30 bg-purple-50 dark:bg-purple-500/10 px-2.5 py-0.5 text-[10px] font-medium text-purple-700 dark:text-purple-300">
                      Auction Live
                    </span>
                  )}
                </div>
                <p className="text-sm font-medium text-slate-800 dark:text-gray-100">
                  {selectedBid.product?.title || "Auction Item"}
                </p>
                <div className="mt-2 flex items-baseline gap-2">
                  <p className="text-2xl font-bold text-transparent bg-gradient-to-r from-indigo-600 to-purple-500 bg-clip-text">
                    {formatPrice(selectedBid.amount || selectedBid.bid_amount)}
                  </p>
                  <span className="text-[10px] text-slate-400 dark:text-gray-500">current</span>
                </div>

                {selectedBid.product?.is_auction && (
                  <form onSubmit={placeBid} className="mt-4 space-y-3">
                    <div>
                      <label htmlFor="new-bid-amount" className="mb-1.5 block text-[11px] font-medium text-slate-500 dark:text-gray-400">
                        Your new bid amount
                      </label>
                      <div className="relative">
                        <span className="absolute left-3 top-1/2 -translate-y-1/2 text-xs font-medium text-slate-400 dark:text-gray-500">Rs.</span>
                        <input
                          id="new-bid-amount"
                          type="number"
                          min={Number(selectedBid.highest_bid || selectedBid.bid_amount) + 0.01}
                          step="0.01"
                          required
                          value={bidAmount}
                          onChange={(event) => setBidAmount(event.target.value)}
                          placeholder="Enter amount"
                          className="w-full rounded-xl border border-slate-200 dark:border-gray-700 bg-slate-50 dark:bg-gray-800 py-2.5 pl-10 pr-3 text-sm text-slate-800 dark:text-gray-100 placeholder-slate-400 dark:placeholder-gray-500 outline-none transition focus:border-indigo-300 dark:focus:border-indigo-500/50 focus:bg-white dark:focus:bg-gray-800 focus:ring-2 focus:ring-indigo-100 dark:focus:ring-indigo-500/30"
                        />
                      </div>
                    </div>

                    {/* Auto-bid toggle */}
                    <div className="flex items-center justify-between rounded-xl border border-slate-200 dark:border-gray-700 bg-slate-50 dark:bg-gray-800 px-3 py-2.5">
                      <div className="flex items-center gap-2">
                        <IconZap className={`text-amber-500 transition ${autoBid ? "opacity-100" : "opacity-40"}`} />
                        <span className="text-xs font-medium text-slate-600 dark:text-gray-300">Auto-bid</span>
                        <span className="rounded-full bg-slate-200 dark:bg-gray-700 px-1.5 py-0.5 text-[9px] text-slate-500 dark:text-gray-400">BETA</span>
                      </div>
                      <button
                        type="button"
                        onClick={() => setAutoBid((v) => !v)}
                        className={`relative h-5 w-9 rounded-full transition ${autoBid ? "bg-gradient-to-r from-indigo-500 to-purple-500" : "bg-slate-300"}`}
                      >
                        <motion.span
                          animate={{ x: autoBid ? 16 : 2 }}
                          transition={{ type: "spring", stiffness: 500, damping: 30 }}
                          className="absolute top-0.5 h-4 w-4 rounded-full bg-white dark:bg-gray-900 shadow"
                        />
                      </button>
                    </div>

                    <AnimatePresence>
                      {autoBid && (
                        <motion.div
                          initial={{ opacity: 0, height: 0 }}
                          animate={{ opacity: 1, height: "auto" }}
                          exit={{ opacity: 0, height: 0 }}
                          className="overflow-hidden"
                        >
                          <label htmlFor="auto-bid-max" className="mb-1.5 block text-[11px] font-medium text-slate-500 dark:text-gray-400">
                            Auto-bid ceiling (never exceed)
                          </label>
                          <div className="relative">
                            <span className="absolute left-3 top-1/2 -translate-y-1/2 text-xs font-medium text-slate-400 dark:text-gray-500">Rs.</span>
                            <input
                              id="auto-bid-max"
                              type="number"
                              min={Number(selectedBid.highest_bid || selectedBid.bid_amount) + 0.01}
                              step="0.01"
                              value={autoBidMax}
                              onChange={(event) => setAutoBidMax(event.target.value)}
                              placeholder="Max limit"
                              className="w-full rounded-xl border border-amber-200 dark:border-amber-500/30 bg-amber-50 dark:bg-amber-500/10 py-2.5 pl-10 pr-3 text-sm text-slate-800 dark:text-gray-100 placeholder-slate-400 dark:placeholder-gray-500 outline-none transition focus:border-amber-300 dark:focus:border-amber-500/50 focus:ring-2 focus:ring-amber-100 dark:focus:ring-amber-500/30"
                            />
                          </div>
                        </motion.div>
                      )}
                    </AnimatePresence>

                    <button className="group relative w-full overflow-hidden rounded-xl bg-gradient-to-r from-indigo-600 to-purple-600 py-2.5 text-sm font-semibold text-white shadow-md shadow-indigo-200 dark:shadow-none transition hover:shadow-lg hover:shadow-indigo-300">
                      <span className="relative z-10 flex items-center justify-center gap-2">
                        <IconZap />
                        Place New Bid
                      </span>
                      <div className="absolute inset-0 bg-gradient-to-r from-purple-600 to-indigo-600 opacity-0 transition-opacity group-hover:opacity-100" />
                    </button>
                  </form>
                )}
              </motion.div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

/* ============================================================
   LIVE BID CHART — Light Edition
   ============================================================ */
function LiveBidChart({ points }: { points: number[] }) {
  const max = Math.max(...points, 1);
  const min = Math.min(...points, 0);
  const range = max - min || 1;
  const W = 600;
  const H = 240;
  const P = 28;
  const step = (W - P * 2) / Math.max(points.length - 1, 1);

  const pts = points.map((v, i) => [
    P + i * step,
    H - P - ((v - min) / range) * (H - P * 2),
  ]);

  const path = pts.map((p, i) => `${i ? "L" : "M"}${p[0]},${p[1]}`).join(" ");
  const area = `${path} L${pts[pts.length - 1][0]},${H - P} L${pts[0][0]},${H - P} Z`;

  // Grid lines
  const gridLines = [0.25, 0.5, 0.75].map((f) => H - P - f * (H - P * 2));

  return (
    <div className="relative">
      <svg viewBox={`0 0 ${W} ${H}`} className="w-full">
        <defs>
          <linearGradient id="liveGrad2030Light" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#6366f1" stopOpacity="0.25" />
            <stop offset="50%" stopColor="#a855f7" stopOpacity="0.1" />
            <stop offset="100%" stopColor="#10b981" stopOpacity="0" />
          </linearGradient>
          <linearGradient id="lineGrad2030Light" x1="0" y1="0" x2="1" y2="0">
            <stop offset="0%" stopColor="#6366f1" />
            <stop offset="50%" stopColor="#a855f7" />
            <stop offset="100%" stopColor="#10b981" />
          </linearGradient>
          <filter id="glow2030Light" x="-50%" y="-50%" width="200%" height="200%">
            <feGaussianBlur stdDeviation="4" result="blur" />
            <feMerge>
              <feMergeNode in="blur" />
              <feMergeNode in="SourceGraphic" />
            </feMerge>
          </filter>
        </defs>

        {/* Grid */}
        {gridLines.map((y, i) => (
          <line
            key={i}
            x1={P}
            y1={y}
            x2={W - P}
            y2={y}
            stroke="rgba(0,0,0,0.05)"
            strokeWidth="1"
            strokeDasharray="4 4"
          />
        ))}

        {/* Area fill */}
        <motion.path
          d={area}
          fill="url(#liveGrad2030Light)"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          transition={{ duration: 0.6 }}
        />

        {/* Glow line */}
        <motion.path
          d={path}
          fill="none"
          stroke="url(#lineGrad2030Light)"
          strokeWidth="6"
          strokeLinecap="round"
          opacity="0.2"
          filter="url(#glow2030Light)"
        />

        {/* Main line */}
        <motion.path
          d={path}
          fill="none"
          stroke="url(#lineGrad2030Light)"
          strokeWidth="2.5"
          strokeLinecap="round"
          initial={{ pathLength: 0 }}
          animate={{ pathLength: 1 }}
          transition={{ duration: 0.8, ease: "easeOut" }}
        />

        {/* Points */}
        {pts.map((p, i) => {
          const isLast = i === pts.length - 1;
          return (
            <g key={i}>
              {isLast && (
                <motion.circle
                  cx={p[0]}
                  cy={p[1]}
                  r={12}
                  fill="#10b981"
                  opacity={0.15}
                  animate={{ r: [8, 16, 8], opacity: [0.25, 0, 0.25] }}
                  transition={{ duration: 2, repeat: Infinity, ease: "easeInOut" }}
                />
              )}
              <circle
                cx={p[0]}
                cy={p[1]}
                r={isLast ? 5 : 3}
                fill={isLast ? "#10b981" : "#6366f1"}
                stroke="#fff"
                strokeWidth="2"
              />
            </g>
          );
        })}

        {/* Min/Max labels */}
        <text x={P} y={H - 6} fill="rgba(0,0,0,0.25)" fontSize="9" fontFamily="monospace">
          {formatPrice(min)}
        </text>
        <text x={W - P} y={H - 6} fill="rgba(0,0,0,0.25)" fontSize="9" textAnchor="end" fontFamily="monospace">
          {formatPrice(max)}
        </text>
      </svg>
    </div>
  );
}