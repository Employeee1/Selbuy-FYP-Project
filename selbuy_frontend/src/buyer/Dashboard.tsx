import { BIDDING_ENABLED } from "../lib/features";
import { useEffect, useMemo, useState } from "react";
import { Link, useNavigate } from "react-router";
import { motion, useMotionValue, useTransform, animate } from "framer-motion";
import { API_BASE } from "../lib/api";
import { connectRealtime } from "../lib/realtime";
import { useCart } from "../context/CartContext";
import {
  getRecommendationHeaders,
  trackRecommendationSignal,
} from "../lib/recommendationSignals";
import { mergeAnonymousHistory } from "../utils/anonymousId";

/* ============================================================
   BUYER DASHBOARD — Advanced Analytics Hub
   Bento Grid · Real-time · Charts · Heatmap · Recommendations
   ============================================================ */

const FALLBACK_IMG = "https://via.placeholder.com/300?text=No+Image";

function dashboardOrderStatus(order: any) {
  const status = String(order.status || "pending").toLowerCase();
  if (["cancelled", "canceled", "returned"].includes(status)) return "cancelled";
  if (["delivered", "completed"].includes(status)) return "completed";
  const age = Date.now() - new Date(order.created_at || 0).getTime();
  if (["pending", "confirmed", "processing", "shipped"].includes(status) && age > 7 * 86400000) return "delayed";
  if (["processing", "confirmed", "shipped"].includes(status)) return "processing";
  return "pending";
}

/* -------------------- Inline Icons (Same Style as Sidebar) -------------------- */
const IconHeart = ({ className = "" }: { className?: string }) => (
  <svg className={className} width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
    <path d="M20.84 4.61a5.5 5.5 0 00-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 00-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 000-7.78z" />
  </svg>
);
const IconCart = ({ className = "" }: { className?: string }) => (
  <svg className={className} width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
    <circle cx="9" cy="21" r="1" />
    <circle cx="20" cy="21" r="1" />
    <path d="M1 1h4l2.68 13.39a2 2 0 002 1.61h9.72a2 2 0 002-1.61L23 6H6" />
  </svg>
);
const IconPackage = ({ className = "" }: { className?: string }) => (
  <svg className={className} width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
    <path d="M21 16V8a2 2 0 00-1-1.73l-7-4a2 2 0 00-2 0l-7 4A2 2 0 003 8v8a2 2 0 001 1.73l7 4a2 2 0 002 0l7-4A2 2 0 0021 16z" />
    <polyline points="3.27 6.96 12 12.01 20.73 6.96" />
    <line x1="12" y1="22.08" x2="12" y2="12" />
  </svg>
);
const IconSparkle = ({ className = "" }: { className?: string }) => (
  <svg className={className} width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
    <path d="M12 3v3M12 18v3M3 12h3M18 12h3M5.6 5.6l2.1 2.1M16.3 16.3l2.1 2.1M5.6 18.4l2.1-2.1M16.3 7.7l2.1-2.1" />
  </svg>
);
const IconTrend = ({ className = "" }: { className?: string }) => (
  <svg className={className} width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    <polyline points="23 6 13.5 15.5 8.5 10.5 1 18" />
    <polyline points="17 6 23 6 23 12" />
  </svg>
);
const IconActivity = ({ className = "" }: { className?: string }) => (
  <svg className={className} width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    <polyline points="22 12 18 12 15 21 9 3 6 12 2 12" />
  </svg>
);
const IconBoardSmall = ({ className = "" }: { className?: string }) => (
  <svg className={className} width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
    <rect x="3" y="3" width="5" height="18" rx="1.5" />
    <rect x="10" y="3" width="5" height="12" rx="1.5" />
    <rect x="17" y="3" width="4" height="15" rx="1.5" />
  </svg>
);
const IconClock = ({ className = "" }: { className?: string }) => (
  <svg className={className} width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    <circle cx="12" cy="12" r="10" />
    <polyline points="12 6 12 12 16 14" />
  </svg>
);
const IconMapPin = ({ className = "" }: { className?: string }) => (
  <svg className={className} width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    <path d="M21 10c0 7-9 13-9 13s-9-6-9-13a9 9 0 0118 0z" />
    <circle cx="12" cy="10" r="3" />
  </svg>
);

/* -------------------- CountUp -------------------- */
function CountUp({ value, prefix = "", suffix = "" }: { value: number; prefix?: string; suffix?: string }) {
  const mv = useMotionValue(0);
  const rounded = useTransform(mv, (v) =>
    `${prefix}${Math.round(v).toLocaleString("en-PK")}${suffix}`
  );
  useEffect(() => {
    const c = animate(mv, value, { duration: 1.1, ease: "easeOut" });
    return c.stop;
  }, [value, mv]);
  return <motion.span>{rounded}</motion.span>;
}

/* -------------------- Sparkline -------------------- */
function Sparkline({ data, color = "#6366f1" }: { data: number[]; color?: string }) {
  if (!data || data.length < 2) return null;
  const max = Math.max(...data, 1);
  const min = Math.min(...data, 0);
  const range = max - min || 1;
  const pts = data
    .map((v, i) => `${(i / (data.length - 1)) * 100},${40 - ((v - min) / range) * 36}`)
    .join(" ");
  return (
    <svg viewBox="0 0 100 40" className="mt-3 h-10 w-full" preserveAspectRatio="none">
      <defs>
        <linearGradient id={`spark-${color.replace("#", "")}`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor={color} stopOpacity="0.35" />
          <stop offset="100%" stopColor={color} stopOpacity="0" />
        </linearGradient>
      </defs>
      <polygon points={`0,40 ${pts} 100,40`} fill={`url(#spark-${color.replace("#", "")})`} />
      <motion.polyline
        initial={{ pathLength: 0 }}
        animate={{ pathLength: 1 }}
        transition={{ duration: 1.2 }}
        points={pts}
        fill="none"
        stroke={color}
        strokeWidth="1.6"
        strokeLinecap="round"
      />
    </svg>
  );
}

/* -------------------- Area Chart -------------------- */
function AreaChart({ data, height = 220 }: { data: { x: string; y: number }[]; height?: number }) {
  const max = Math.max(...data.map((d) => d.y), 1);
  const W = 600;
  const H = height;
  const P = 24;
  const step = (W - P * 2) / Math.max(data.length - 1, 1);
  const pts = data.map((d, i) => [P + i * step, H - P - (d.y / max) * (H - P * 2)]);
  const path = pts.map((p, i) => `${i ? "L" : "M"}${p[0]},${p[1]}`).join(" ");
  const area = `${path} L${pts[pts.length - 1][0]},${H - P} L${pts[0][0]},${H - P} Z`;
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="w-full">
      <defs>
        <linearGradient id="areaGrad" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#6366f1" stopOpacity="0.35" />
          <stop offset="100%" stopColor="#6366f1" stopOpacity="0" />
        </linearGradient>
      </defs>
      {[0.25, 0.5, 0.75].map((g) => (
        <line
          key={g}
          x1={P}
          x2={W - P}
          y1={P + g * (H - P * 2)}
          y2={P + g * (H - P * 2)}
          stroke="currentColor"
          strokeOpacity="0.06"
        />
      ))}
      <motion.path
        d={area}
        fill="url(#areaGrad)"
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        transition={{ duration: 0.8 }}
      />
      <motion.path
        d={path}
        fill="none"
        stroke="#6366f1"
        strokeWidth="2.2"
        strokeLinecap="round"
        initial={{ pathLength: 0 }}
        animate={{ pathLength: 1 }}
        transition={{ duration: 1.4, ease: "easeOut" }}
      />
      {pts.map((p, i) => (
        <motion.circle
          key={i}
          cx={p[0]}
          cy={p[1]}
          r="3.5"
          fill="#6366f1"
          stroke="#fff"
          strokeWidth="1.5"
          initial={{ scale: 0 }}
          animate={{ scale: 1 }}
          transition={{ delay: 0.6 + i * 0.03 }}
        />
      ))}
    </svg>
  );
}

/* -------------------- Donut Chart -------------------- */
function DonutChart({
  data,
  size = 180,
}: {
  data: { label: string; value: number; color: string }[];
  size?: number;
}) {
  const total = data.reduce((s, d) => s + d.value, 0) || 1;
  const R = size / 2 - 12;
  const C = 2 * Math.PI * R;
  let acc = 0;
  return (
    <svg viewBox={`0 0 ${size} ${size}`} width={size} height={size}>
      <circle cx={size / 2} cy={size / 2} r={R} fill="none" stroke="currentColor" strokeOpacity="0.08" strokeWidth="16" />
      {data.map((d, i) => {
        const frac = d.value / total;
        const dash = frac * C;
        const offset = -acc * C;
        acc += frac;
        return (
          <motion.circle
            key={i}
            cx={size / 2}
            cy={size / 2}
            r={R}
            fill="none"
            stroke={d.color}
            strokeWidth="16"
            strokeDasharray={`${dash} ${C - dash}`}
            strokeDashoffset={offset}
            strokeLinecap="butt"
            transform={`rotate(-90 ${size / 2} ${size / 2})`}
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            transition={{ delay: i * 0.12, duration: 0.5 }}
          />
        );
      })}
      <text x="50%" y="47%" textAnchor="middle" className="fill-current text-2xl font-bold" dy="0.35em">
        {total}
      </text>
      <text x="50%" y="60%" textAnchor="middle" className="fill-current text-[10px] uppercase opacity-60">
        Total
      </text>
    </svg>
  );
}

/* -------------------- Horizontal Bar Chart -------------------- */
function BarChartH({ data, max }: { data: { label: string; value: number }[]; max?: number }) {
  const m = max ?? Math.max(...data.map((d) => d.value), 1);
  return (
    <div className="space-y-3">
      {data.map((d, i) => (
        <div key={d.label}>
          <div className="mb-1 flex justify-between text-xs">
            <span className="text-gray-600 dark:text-gray-300">{d.label}</span>
            <span className="font-semibold text-gray-800 dark:text-white">{d.value}</span>
          </div>
          <div className="h-2 overflow-hidden rounded-full bg-gray-200/70 dark:bg-white/10">
            <motion.div
              initial={{ width: 0 }}
              animate={{ width: `${(d.value / m) * 100}%` }}
              transition={{ duration: 0.9, delay: i * 0.08, ease: "easeOut" }}
              className="h-full rounded-full bg-gradient-to-r from-indigo-500 to-purple-500"
            />
          </div>
        </div>
      ))}
    </div>
  );
}

/* -------------------- Heatmap -------------------- */
function Heatmap({ matrix }: { matrix: number[][] }) {
  const days = ["S", "M", "T", "W", "T", "F", "S"];
  return (
    <div className="overflow-x-auto">
      <div className="inline-block">
        <div className="ml-8 grid grid-cols-[repeat(24,1fr)] gap-0.5">
          {Array.from({ length: 24 }).map((_, h) => (
            <div key={h} className="text-center text-[9px] text-gray-400 dark:text-gray-500">
              {h % 6 === 0 ? h : ""}
            </div>
          ))}
        </div>
        {matrix.map((row, d) => (
          <div key={d} className="flex items-center gap-1">
            <span className="w-6 text-[10px] text-gray-400 dark:text-gray-500">{days[d]}</span>
            <div className="grid grid-cols-[repeat(24,1fr)] gap-0.5">
              {row.map((v, h) => (
                <motion.div
                  key={h}
                  initial={{ scale: 0 }}
                  animate={{ scale: 1 }}
                  transition={{ delay: (d * 24 + h) * 0.0015 }}
                  title={`${v} actions at hour ${h}`}
                  className="h-3.5 w-3.5"
                >
                  <div
                    className="h-full w-full rounded-sm"
                    style={{
                      background:
                      v > 0
                        ? `rgba(99,102,241,${0.15 + v * 0.18})`
                        : "rgba(148,163,184,0.12)",
                    }}
                  />
                </motion.div>
              ))}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

/* -------------------- KPI Card -------------------- */
function KpiCard({
  label,
  value,
  icon,
  trend,
  spark,
  prefix,
  suffix,
  danger,
}: {
  label: string;
  value: number;
  icon: React.ReactNode;
  trend?: number;
  spark?: number[];
  prefix?: string;
  suffix?: string;
  danger?: boolean;
}) {
  return (
    <motion.div
      whileHover={{ y: -6, scale: 1.015, boxShadow: "0 24px 48px -12px rgba(0,0,0,0.18)" }}
      transition={{ type: "spring", stiffness: 300, damping: 22 }}
      className="relative overflow-hidden rounded-2xl border border-white/60 bg-white/70 p-5 shadow-[0_8px_32px_-8px_rgba(15,23,42,0.12)] backdrop-blur-xl dark:border-white/10 dark:bg-white/[0.04]"
    >
      <div className="flex items-start justify-between">
        <div>
          <p className="text-xs font-medium uppercase tracking-wider text-gray-500 dark:text-gray-400">
            {label}
          </p>
          <p className={`mt-2 text-2xl font-bold ${danger ? "text-rose-500" : "text-gray-900 dark:text-white"}`}>
            <CountUp value={value} prefix={prefix} suffix={suffix} />
          </p>
          {typeof trend === "number" && (
            <p className={`mt-1 text-xs font-semibold ${trend >= 0 ? "text-emerald-500" : "text-rose-500"}`}>
              {trend >= 0 ? "▲" : "▼"} {Math.abs(trend)}% vs last period
            </p>
          )}
        </div>
        <div className="grid h-11 w-11 place-items-center rounded-xl bg-indigo-50 text-indigo-600 dark:bg-indigo-500/15 dark:text-indigo-400">
          {icon}
        </div>
      </div>
      {spark && spark.length > 1 && <Sparkline data={spark} />}
    </motion.div>
  );
}

/* ============================================================
   MAIN COMPONENT
   ============================================================ */
export default function BuyerDashboard() {
  const navigate = useNavigate();
  const { totalPrice: cartValue } = useCart();
  const [user, setUser] = useState<any>(null);
  const [products, setProducts] = useState<any[]>([]);
  const [recommended, setRecommended] = useState<any[]>([]);
  const [recSource, setRecSource] = useState<string>("");
  const [recError, setRecError] = useState("");
  const [loading, setLoading] = useState(true);
  const [recLoading, setRecLoading] = useState(true);
  const [range, setRange] = useState<"7d" | "30d" | "90d">("7d");
  const [orders, setOrders] = useState<any[]>([]);
  const [activeListings, setActiveListings] = useState(0);
  const [bids, setBids] = useState<any[]>([]);
  const [wishlist, setWishlist] = useState<any[]>([]);
  const [feed, setFeed] = useState<any[]>([]);
  const [dataError, setDataError] = useState("");

  useEffect(() => {
    let mounted = true;
    let requestInFlight = false;
    let refreshPending = false;
    let hasLoaded = false;
    let refreshTimer: number | undefined;
    let requestController: AbortController | undefined;

    const scheduleRefresh = () => {
      if (refreshTimer) window.clearTimeout(refreshTimer);
      refreshTimer = window.setTimeout(() => {
        void loadRecommendations();
      }, 350);
    };

    const loadRecommendations = async () => {
      if (requestInFlight) {
        refreshPending = true;
        return;
      }

      requestInFlight = true;
      requestController = new AbortController();
      const timeout = window.setTimeout(() => requestController?.abort(), 15000);
      if (!hasLoaded) setRecLoading(true);
      setRecError("");
      try {
        const response = await fetch(`${API_BASE}/recommendations?n=8`, {
          headers: getRecommendationHeaders(),
          credentials: "include",
          signal: requestController.signal,
        });
        const result = await response.json();
        if (!response.ok || !result.success) {
          throw new Error(result.message || "Recommendation request failed");
        }
        if (!Array.isArray(result.data)) {
          throw new Error("Recommendation response did not contain a product list");
        }
        if (mounted) {
          setRecommended(result.data);
          setRecSource(result.source || "popular");
        }
      } catch (error) {
        if (mounted && !(error instanceof DOMException && error.name === "AbortError")) {
          console.error("Fetch recommendations failed:", error);
          setRecError("We couldn't load recommendations right now.");
          setRecSource("error");
        }
      } finally {
        window.clearTimeout(timeout);
        requestInFlight = false;
        hasLoaded = true;
        if (mounted) setRecLoading(false);
        if (refreshPending) {
          refreshPending = false;
          scheduleRefresh();
        }
      }
    };

    const onRecommendationSignal = () => scheduleRefresh();
    const mergePendingGuestActivity = async () => {
      const anonymousId = localStorage.getItem("selbuy_guest_id");
      if (!anonymousId) return;
      const merged = await mergeAnonymousHistory();
      if (!mounted || !merged) return;
      localStorage.removeItem("selbuy_guest_id");
      onRecommendationSignal();
    };
    const onFocus = () => {
      void mergePendingGuestActivity();
      onRecommendationSignal();
    };
    window.addEventListener("selbuy:recommendation-signal", onRecommendationSignal);
    window.addEventListener("selbuy:recommendation-refresh", onRecommendationSignal);
    window.addEventListener("focus", onFocus);
    void mergePendingGuestActivity();
    void loadRecommendations();

    return () => {
      mounted = false;
      requestController?.abort();
      if (refreshTimer) window.clearTimeout(refreshTimer);
      window.removeEventListener("selbuy:recommendation-signal", onRecommendationSignal);
      window.removeEventListener("selbuy:recommendation-refresh", onRecommendationSignal);
      window.removeEventListener("focus", onFocus);
    };
  }, []);

  /* ---------------- Greeting ---------------- */
  const greeting = useMemo(() => {
    const h = new Date().getHours();
    if (h < 12) return "Good morning";
    if (h < 18) return "Good afternoon";
    return "Good evening";
  }, []);

  /* ---------------- Auth + Initial Fetch ---------------- */
  useEffect(() => {
    const stored = localStorage.getItem("user");
    if (!stored) {
      navigate("/signin");
      return;
    }
    const parsed = JSON.parse(stored);
    setUser(parsed);

    // Pending product from welcome page
    const params = new URLSearchParams(window.location.search);
    const productId = params.get("product");
    const action = params.get("action");
    if (productId && action === "buy") {
      window.history.replaceState({}, "", "/buyer/dashboard");
      navigate(`/product/${productId}`);
      return;
    }

    fetch(`${API_BASE}/products?limit=8`)
      .then((res) => res.json())
      .then((result) => {
        if (result.success) {
          setProducts(result.data || []);
          setActiveListings(Number(result.total ?? result.count ?? 0));
        }
      })
      .catch(console.error)
      .finally(() => setLoading(false));

    const headers: Record<string, string> = { Accept: "application/json" };
    const token = localStorage.getItem("token") || parsed?.token || "";
    if (token) headers.Authorization = `Bearer ${token}`;

    const loadPersonalData = () =>
      Promise.all([
        fetch(`${API_BASE}/orders/my`, { headers }).then((response) => response.json()),
        BIDDING_ENABLED ? fetch(`${API_BASE}/bids/my`, { headers }).then((response) => response.json()) : Promise.resolve({ success: true, data: [] }),
        fetch(`${API_BASE}/wishlist`, { headers }).then((response) => response.json()),
        fetch(`${API_BASE}/activities/my`, { headers }).then((response) => response.json()),
      ]).then(([ordersResult, bidsResult, wishlistResult, activityResult]) => {
        const failures = [ordersResult, bidsResult, wishlistResult, activityResult].filter((result) => !result.success);
        if (failures.length) throw new Error(failures[0].message || "Some dashboard information could not be loaded");
        setOrders(ordersResult.orders || ordersResult.data || []);
        setBids(bidsResult.bids || bidsResult.data || []);
        setWishlist(wishlistResult.data || wishlistResult.items || []);
        setFeed(activityResult.data || []);
        setDataError("");
      });

    loadPersonalData().catch((error: Error) => setDataError(error.message));
    const disconnectRealtime = connectRealtime(() => {
      loadPersonalData().catch((error: Error) => setDataError(error.message));
      fetch(`${API_BASE}/products?limit=8`)
        .then((response) => response.json())
        .then((result) => {
          if (!result.success) throw new Error(result.message || "Unable to refresh listings");
          setProducts(result.data || []);
          setActiveListings(Number(result.total ?? result.count ?? 0));
        })
        .catch((error: Error) => setDataError(error.message));
    });
    const onBuyerDataChanged = () => {
      loadPersonalData().catch((error: Error) => setDataError(error.message));
    };
    window.addEventListener("selbuy:recommendation-signal", onBuyerDataChanged);
    window.addEventListener("selbuy:recommendation-refresh", onBuyerDataChanged);
    return () => {
      disconnectRealtime();
      window.removeEventListener("selbuy:recommendation-signal", onBuyerDataChanged);
      window.removeEventListener("selbuy:recommendation-refresh", onBuyerDataChanged);
    };
  }, [navigate]);

  /* ---------------- Time Series Data ---------------- */
  const spendData = useMemo(() => {
    const days = range === "7d" ? 7 : range === "30d" ? 30 : 90;
    const start = Date.now() - days * 24 * 60 * 60 * 1000;
    const totals = new Map<string, number>();
    orders
      .filter((order) => new Date(order.created_at).getTime() >= start)
      .forEach((order) => {
        const day = new Date(order.created_at).toLocaleDateString("en-CA");
        totals.set(day, (totals.get(day) || 0) + Number(order.total_amount || 0));
      });
    return [...totals].sort(([left], [right]) => left.localeCompare(right)).map(([day, value]) => ({ x: day, y: value }));
  }, [orders, range]);

  const biddingData = useMemo(() => {
    const counts = new Map<string, number>();
    bids.forEach((bid) => {
      const date = new Date(bid.created_at).toLocaleDateString("en-CA");
      counts.set(date, (counts.get(date) || 0) + 1);
    });
    return [...counts].sort(([left], [right]) => left.localeCompare(right)).slice(-10).map(([day, value]) => ({ x: day, y: value }));
  }, [bids]);

  const heatmap = useMemo(
    () => {
      const matrix = Array.from({ length: 7 }, () => Array.from({ length: 24 }, () => 0));
      for (const activity of feed) {
        const date = new Date(activity.created_at);
        if (Number.isNaN(date.getTime())) continue;
        const day = (date.getDay() + 6) % 7;
        matrix[day][date.getHours()] += 1;
      }
      return matrix;
    },
    [feed]
  );

  /* ---------------- Loading ---------------- */
  if (loading) {
    return (
      <div className="flex items-center justify-center min-h-[60vh]">
        <div className="w-8 h-8 border-4 border-indigo-500 border-t-transparent rounded-full animate-spin" />
      </div>
    );
  }

  /* ============================================================
     RENDER
     ============================================================ */
  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      transition={{ duration: 0.4 }}
      className="space-y-6"
    >
      {/* ============ GREETING HEADER ============ */}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-3xl font-bold text-gray-900 dark:text-white">
            {greeting}, {user?.name?.split(" ")[0] || "there"} 👋
          </h1>
          <p className="mt-1 text-sm text-gray-500 dark:text-gray-400">
            {new Date().toLocaleDateString("en-PK", {
              weekday: "long",
              day: "numeric",
              month: "long",
              year: "numeric",
            })}{" "}
            ·{" "}
            <span className="inline-flex items-center gap-1 text-gray-500 dark:text-gray-400">
              Marketplace snapshot
            </span>
          </p>
        </div>
        <div className="flex gap-2">
          {(["7d", "30d", "90d"] as const).map((r) => (
            <button
              key={r}
              onClick={() => setRange(r)}
              className={`rounded-lg px-3.5 py-1.5 text-xs font-semibold uppercase transition-all duration-300 ${
                range === r
                  ? "bg-indigo-600 text-white shadow-md"
                  : "bg-white/70 text-gray-600 hover:bg-gray-100 dark:hover:bg-gray-800 dark:bg-white/5 dark:text-gray-300"
              }`}
            >
              {r}
            </button>
          ))}
        </div>
      </div>

      {dataError && <p role="alert" className="rounded-lg bg-amber-50 dark:bg-amber-500/10 p-3 text-sm text-amber-800 dark:text-amber-200">{dataError}</p>}

      {/* ============ KPI ROW ============ */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-5">
        <KpiCard label="Active Listings" value={activeListings} icon={<IconPackage />} />
        <KpiCard label="Total Orders" value={orders.length} icon={<IconPackage />} />
        <KpiCard
          label="Wishlist Items"
          value={wishlist.length}
          icon={<IconHeart />}
        />
        <KpiCard
          label="Cart Value"
          value={cartValue}
          prefix="Rs "
          icon={<IconCart />}
        />
        <KpiCard
          label="Pending Orders"
          value={orders.filter((order) => String(order.status).toLowerCase() === "pending").length}
          icon={<IconPackage />}
        />
      </div>

      {/* ============ TASK BOARD TILE ============ */}
      <motion.div
        initial={{ opacity: 0, y: 8 }}
        animate={{ opacity: 1, y: 0 }}
        whileHover={{ y: -4, boxShadow: "0 12px 32px -8px rgba(15,23,42,0.18)" }}
        className="mt-4 rounded-2xl border border-white/60 bg-white/70 bg-gradient-to-br from-indigo-100/50 via-violet-100/60 to-pink-100/60 p-5 shadow-[0_8px_32px_-8px_rgba(15,23,42,0.12)] backdrop-blur-xl dark:border-white/10 dark:bg-white/[0.04]"
      >
        <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
          <div>
            <h3 className="flex items-center gap-2 text-base font-semibold text-gray-800 dark:text-white">
              <IconBoardSmall /> Task Board
            </h3>
            <p className="mt-1 max-w-xl text-xs text-gray-500 dark:text-gray-400">
              Drag tasks between columns, track due dates and priorities, and manage assignees — all in sync with the workspace.
            </p>
          </div>
          <Link
            to="/board"
            className="mt-4 inline-flex items-center gap-2 rounded-full bg-indigo-600 px-5 py-2.5 text-xs font-semibold text-white shadow-md shadow-indigo-200 dark:shadow-none transition hover:bg-indigo-700"
          >
            Open Task Board
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round">
              <path d="M9 6l6 6-6 6" />
            </svg>
          </Link>
        </div>
      </motion.div>

      {/* ============ BENTO GRID ============ */}
      <div className="mt-4 grid grid-cols-1 gap-4 lg:grid-cols-6">
        {/* Spending Trend — big */}
        <motion.div
          className="rounded-2xl border border-white/60 bg-white/70 p-5 shadow-sm backdrop-blur-xl dark:border-white/10 dark:bg-white/[0.04] lg:col-span-4"
        >
          <div className="mb-4 flex items-center justify-between">
            <div>
              <h3 className="text-sm font-semibold text-gray-800 dark:text-white">
                Spending Trend
              </h3>
              <p className="text-xs text-gray-500 dark:text-gray-400">Last {range}</p>
            </div>
            <IconTrend className="text-indigo-500" />
          </div>
          {spendData.length ? <AreaChart data={spendData} height={240} /> : <p className="py-16 text-center text-sm text-gray-500 dark:text-gray-400">No order spending in this period.</p>}
        </motion.div>

        {/* Order Status Distribution — donut */}
        <div className="rounded-2xl border border-white/60 bg-white/70 p-5 shadow-sm backdrop-blur-xl dark:border-white/10 dark:bg-white/[0.04] lg:col-span-2">
          <h3 className="mb-3 text-sm font-semibold text-gray-800 dark:text-white">
            Order Status
          </h3>
          <div className="flex items-center justify-center">
            {orders.length ? (
              <DonutChart data={["pending", "processing", "completed", "delayed", "cancelled"].map((status) => ({
                label: status,
                value: orders.filter((order) => dashboardOrderStatus(order) === status).length,
                color: status === "pending" ? "#f59e0b" : status === "cancelled" ? "#ef4444" : status === "completed" ? "#10b981" : status === "delayed" ? "#f97316" : "#3b82f6",
              }))} />
            ) : <p className="py-8 text-sm text-gray-500 dark:text-gray-400">No orders yet.</p>}
          </div>
          <div className="mt-3 grid grid-cols-2 gap-2 text-xs">
            {["pending", "processing", "completed", "delayed", "cancelled"].map((status) => {
              const colors: Record<string, string> = { pending: "#f59e0b", processing: "#3b82f6", completed: "#10b981", delayed: "#f97316", cancelled: "#ef4444" };
              const count = orders.filter((order) => dashboardOrderStatus(order) === status).length;
              return (
              <div key={status} className="flex items-center gap-2">
                <span className="h-2.5 w-2.5 rounded-full" style={{ background: colors[status] }} />
                <span className="capitalize text-gray-500 dark:text-gray-400">{status}</span>
                <span className="ml-auto font-semibold text-gray-800 dark:text-white">{count}</span>
              </div>
              );
            })}
          </div>
        </div>

        {BIDDING_ENABLED && (<>
        {/* Bidding Performance */}
        <div className="rounded-2xl border border-white/60 bg-white/70 p-5 shadow-sm backdrop-blur-xl dark:border-white/10 dark:bg-white/[0.04] lg:col-span-3">
          <h3 className="mb-3 text-sm font-semibold text-gray-800 dark:text-white">
            Bidding Performance
          </h3>
          <div className="mb-4 grid grid-cols-3 gap-2 text-center">
            <div className="rounded-lg bg-indigo-50 p-2 dark:bg-indigo-500/10"><p className="text-lg font-bold text-gray-900 dark:text-white">{bids.length}</p><p className="text-[11px] text-gray-500">Total bids</p></div>
            <div className="rounded-lg bg-blue-50 p-2 dark:bg-blue-500/10"><p className="text-lg font-bold text-gray-900 dark:text-white">{bids.filter((bid) => new Date(bid.product?.auction_end || 0).getTime() > Date.now()).length}</p><p className="text-[11px] text-gray-500">Active</p></div>
            <div className="rounded-lg bg-emerald-50 p-2 dark:bg-emerald-500/10"><p className="text-lg font-bold text-gray-900 dark:text-white">{bids.filter((bid) => ["won", "winner"].includes(String(bid.status || "").toLowerCase()) || bid.is_winner === true).length}</p><p className="text-[11px] text-gray-500">Won</p></div>
          </div>
          {biddingData.length ? <AreaChart data={biddingData} height={170} /> : <p className="py-10 text-center text-sm text-gray-500 dark:text-gray-400">No bids yet.</p>}
        </div>
        </>)}


        {/* Category Interest */}
        <div className="rounded-2xl border border-white/60 bg-white/70 p-5 shadow-sm backdrop-blur-xl dark:border-white/10 dark:bg-white/[0.04] lg:col-span-3">
          <h3 className="mb-3 text-sm font-semibold text-gray-800 dark:text-white">
            Category Interest
          </h3>
          {[...new Set(feed.map((activity) => activity.category).filter(Boolean))].length ? <BarChartH data={[...new Set(feed.map((activity) => activity.category).filter(Boolean))].map((category) => ({
            label: String(category),
            value: feed.filter((activity) => activity.category === category).length,
          }))} /> : <p className="py-8 text-center text-sm text-gray-500 dark:text-gray-400">No category activity available yet.</p>}
        </div>

        {/* Activity Heatmap */}
        <div className="rounded-2xl border border-white/60 bg-white/70 p-5 shadow-sm backdrop-blur-xl dark:border-white/10 dark:bg-white/[0.04] lg:col-span-4">
          <h3 className="mb-3 text-sm font-semibold text-gray-800 dark:text-white">
            Activity Heatmap
          </h3>
          <Heatmap matrix={heatmap} />
        </div>

        {/* Live Activity Feed */}
        <div className="rounded-2xl border border-white/60 bg-white/70 p-5 shadow-sm backdrop-blur-xl dark:border-white/10 dark:bg-white/[0.04] lg:col-span-2">
          <div className="mb-3 flex items-center gap-2">
            <IconActivity className="text-indigo-500" />
            <h3 className="text-sm font-semibold text-gray-800 dark:text-white">
              Recent Activity
            </h3>
          </div>
          <div className="max-h-64 space-y-2 overflow-y-auto pr-1">
            {feed.slice(0, 8).map((f) => (
              <motion.div
                key={f.id}
                initial={{ opacity: 0, x: 20 }}
                animate={{ opacity: 1, x: 0 }}
                className="rounded-lg border border-gray-100 bg-white/70 p-2.5 text-xs dark:border-white/10 dark:bg-white/5"
              >
                <p className="font-medium capitalize text-gray-800 dark:text-white">{String(f.activity_type || "Activity").replace(/_/g, " ")}</p>
                <p className="mt-0.5 flex items-center gap-1 text-[10px] text-gray-400 dark:text-gray-500">
                  <IconClock /> {f.created_at ? new Date(f.created_at).toLocaleString() : "—"}
                </p>
              </motion.div>
            ))}
            {feed.length === 0 && <p className="py-6 text-center text-sm text-gray-500 dark:text-gray-400">No recent activity.</p>}
          </div>
        </div>
      </div>

      {/* ============ RECOMMENDED FOR YOU ============ */}
      <div>
        <div className="mb-4 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <h2 className="flex items-center gap-2 text-lg font-semibold text-gray-900 dark:text-white">
              <IconSparkle className="text-indigo-500" /> Recommended for You
            </h2>
            {!recLoading && recSource && (
              <span
                className={`text-xs font-medium px-2.5 py-1 rounded-full ${
                    ["trained_model", "hybrid", "als", "content", "supabase_personalized", "selbuy_live_content"].includes(recSource)
                    ? "bg-emerald-100 text-emerald-700 dark:bg-emerald-900/30 dark:text-emerald-400"
                    : "bg-gray-100 text-gray-600 dark:bg-gray-700 dark:text-gray-300"
                }`}
              >
                  {["trained_model", "hybrid", "als", "content", "selbuy_live_content"].includes(recSource)
                  ? "AI Model"
                  : recSource === "supabase_personalized"
                  ? "Based on your activity"
                  : recSource === "popular"
                  || recSource === "popular_fallback"
                  ? "Popular"
                    : recSource === "related"
                    ? "Based on your activity"
                    : recSource}
                </span>
            )}
          </div>
          <Link to="/buyer/browse" className="text-sm text-indigo-600 dark:text-indigo-400 hover:underline">
            View all →
          </Link>
        </div>

        {recLoading ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            {Array.from({ length: 4 }).map((_, i) => (
              <div
                key={i}
                className="rounded-2xl border border-gray-100 bg-white dark:border-white/10 dark:bg-white/[0.04] overflow-hidden animate-pulse"
              >
                <div className="w-full h-40 bg-gray-200 dark:bg-gray-700" />
                <div className="p-4 space-y-2">
                  <div className="h-4 bg-gray-200 dark:bg-gray-700 rounded w-3/4" />
                  <div className="h-4 bg-gray-200 dark:bg-gray-700 rounded w-1/2" />
                </div>
              </div>
            ))}
          </div>
        ) : recError && recommended.length === 0 ? (
          <div className="flex items-center gap-3 text-sm text-rose-600 dark:text-rose-400" role="status">
            <span>{recError}</span>
            <button
              type="button"
              className="font-semibold underline"
              onClick={() => window.dispatchEvent(new Event("selbuy:recommendation-refresh"))}
            >
              Try again
            </button>
          </div>
        ) : recommended.length === 0 ? (
          <p className="text-gray-500 dark:text-gray-400">
            No recommendations yet. Browse products to get personalized suggestions.
          </p>
        ) : (
          <div className="flex gap-4 overflow-x-auto pb-3">
            {recommended.map((product) => (
              <motion.div
                key={product.id}
                whileHover={{ y: -8, rotateX: 4, rotateY: -4, scale: 1.02 }}
                transition={{ type: "spring", stiffness: 300, damping: 20 }}
                className="min-w-[240px] flex-shrink-0"
                style={{ perspective: 1000 }}
              >
                <Link
                  to={`/product/${product.id}`}
                  onClick={() => void trackRecommendationSignal("click", String(product.id))}
                  className="block overflow-hidden rounded-2xl border border-white/60 bg-white/70 shadow-sm backdrop-blur-xl transition-shadow hover:shadow-xl dark:border-white/10 dark:bg-white/[0.04]"
                >
                  {["trained_model", "selbuy_live_content"].includes(recSource) && (
                    <span className="absolute top-2 left-2 z-10 text-[10px] font-bold bg-emerald-500 text-white px-2 py-0.5 rounded-md shadow">
                      AI Pick
                    </span>
                  )}
                  <img
                    src={product.images?.[0] || FALLBACK_IMG}
                    alt={product.title}
                    className="w-full h-40 object-cover"
                    onError={(e) => {
                      (e.target as HTMLImageElement).src = FALLBACK_IMG;
                    }}
                  />
                  <div className="p-4">
                    <h3 className="font-medium text-gray-800 dark:text-white line-clamp-1">
                      {product.title}
                    </h3>
                    <p className="text-indigo-600 dark:text-indigo-400 font-semibold mt-1">
                      Rs. {Number(product.price).toLocaleString()}
                    </p>
                    <p className="text-xs text-gray-500 dark:text-gray-400 mt-1 flex items-center gap-1">
                      <IconMapPin /> {product.location || "Pakistan"}
                    </p>
                  </div>
                </Link>
              </motion.div>
            ))}
          </div>
        )}
      </div>

      {/* ============ LATEST PRODUCTS ============ */}
      <div>
        <div className="mb-4 flex items-center justify-between">
          <h2 className="text-lg font-semibold text-gray-900 dark:text-white">
            Latest Products
          </h2>
          <Link to="/buyer/browse" className="text-sm text-indigo-600 dark:text-indigo-400 hover:underline">
            View all →
          </Link>
        </div>
        {products.length === 0 ? (
          <p className="text-gray-500 dark:text-gray-400">No products available yet.</p>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            {products.map((product) => (
              <motion.div
                key={product.id}
                whileHover={{ y: -6, scale: 1.01 }}
                transition={{ type: "spring", stiffness: 300, damping: 22 }}
              >
                <Link
                  to={`/product/${product.id}`}
                  className="block overflow-hidden rounded-2xl border border-white/60 bg-white/70 shadow-sm backdrop-blur-xl transition-shadow hover:shadow-lg dark:border-white/10 dark:bg-white/[0.04]"
                >
                  <img
                    src={product.images?.[0] || FALLBACK_IMG}
                    alt={product.title}
                    className="w-full h-40 object-cover"
                    onError={(e) => {
                      (e.target as HTMLImageElement).src = FALLBACK_IMG;
                    }}
                  />
                  <div className="p-4">
                    <h3 className="font-medium text-gray-800 dark:text-white line-clamp-1">
                      {product.title}
                    </h3>
                    <p className="text-indigo-600 dark:text-indigo-400 font-semibold mt-1">
                      Rs. {Number(product.price).toLocaleString()}
                    </p>
                    <p className="text-xs text-gray-500 dark:text-gray-400 mt-1 flex items-center gap-1">
                      <IconMapPin /> {product.location || "Pakistan"}
                    </p>
                  </div>
                </Link>
              </motion.div>
            ))}
          </div>
        )}
      </div>
    </motion.div>
  );
}
