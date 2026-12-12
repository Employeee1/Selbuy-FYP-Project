import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link, useNavigate } from "react-router";
import {
  AlertTriangle,
  ArrowDownRight,
  ArrowRight,
  ArrowUpRight,
  BarChart3,
  Boxes,
  CheckCircle2,
  ChevronRight,
  Clock3,
  Eye,
  Package,
  PackageCheck,
  Plus,
  Receipt,
  RefreshCw,
  Search,
  ShoppingBag,
  Store,
  Truck,
  Wallet,
} from "lucide-react";
import { API_BASE } from "../lib/api";
import { connectRealtime } from "../lib/realtime";

/* ============================================================
   SELLER DASHBOARD — store overview built only from real data:
   /products/seller/:id  +  /seller/orders  (live-refreshed)
   ============================================================ */

/* ===================== TYPES ===================== */
interface Product {
  id: string;
  title: string;
  price: number;
  category: string;
  status: string;
  views?: number;
  stock?: number;
  is_auction?: boolean;
  images?: string[];
  created_at?: string;
}

interface OrderItem {
  productId?: string;
  productName?: string;
  productImage?: string;
  quantity?: number;
  price?: number;
}

interface Order {
  id: string;
  orderNumber?: string;
  customerName?: string;
  status: string;
  totalAmount?: number;
  paymentStatus?: string;
  paymentMethod?: string;
  shippingCity?: string;
  orderDate?: string;
  items?: OrderItem[];
}

type RangeKey = "7D" | "30D" | "90D";
const RANGE_DAYS: Record<RangeKey, number> = { "7D": 7, "30D": 30, "90D": 90 };
const DAY = 24 * 60 * 60 * 1000;

const CLOSED_STATUSES = ["Cancelled", "Rejected", "Returned", "Failed"];

/* ===================== HELPERS ===================== */
const pkr = (n: number) => `Rs. ${Math.round(n || 0).toLocaleString("en-PK")}`;

function compactPkr(n: number) {
  if (n >= 1_000_000) return `Rs. ${(n / 1_000_000).toFixed(1)}M`;
  if (n >= 1_000) return `Rs. ${(n / 1_000).toFixed(n >= 10_000 ? 0 : 1)}k`;
  return pkr(n);
}

function timeAgo(iso?: string) {
  if (!iso) return "—";
  const mins = Math.floor((Date.now() - new Date(iso).getTime()) / 60000);
  if (mins < 1) return "just now";
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h ago`;
  const days = Math.floor(hrs / 24);
  if (days < 30) return `${days}d ago`;
  return new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "short" });
}

function greeting() {
  const h = new Date().getHours();
  if (h < 12) return "Good morning";
  if (h < 17) return "Good afternoon";
  return "Good evening";
}

const orderTime = (o: Order) => (o.orderDate ? new Date(o.orderDate).getTime() : 0);
const orderAmount = (o: Order) => Number(o.totalAmount || 0);
const isClosed = (o: Order) => CLOSED_STATUSES.includes(o.status);

/** % change; null when there is nothing to compare against */
function pctChange(current: number, previous: number): number | null {
  if (previous <= 0) return current > 0 ? null : 0;
  return ((current - previous) / previous) * 100;
}

const ORDER_STATUS: Record<string, { label: string; chip: string; bar: string; Icon: typeof Clock3 }> = {
  Pending: { label: "New / Pending", chip: "bg-amber-50 text-amber-700 ring-amber-600/15 dark:bg-amber-500/10 dark:text-amber-400", bar: "bg-amber-400", Icon: Clock3 },
  Processing: { label: "Processing", chip: "bg-sky-50 text-sky-700 ring-sky-600/15 dark:bg-sky-500/10 dark:text-sky-400", bar: "bg-sky-500", Icon: Package },
  Shipped: { label: "Shipped", chip: "bg-violet-50 text-violet-700 ring-violet-600/15 dark:bg-violet-500/10 dark:text-violet-400", bar: "bg-violet-500", Icon: Truck },
  Delivered: { label: "Delivered", chip: "bg-emerald-50 text-emerald-700 ring-emerald-600/15 dark:bg-emerald-500/10 dark:text-emerald-400", bar: "bg-emerald-500", Icon: PackageCheck },
  Closed: { label: "Cancelled / Rejected", chip: "bg-rose-50 text-rose-700 ring-rose-600/15 dark:bg-rose-500/10 dark:text-rose-400", bar: "bg-rose-400", Icon: AlertTriangle },
};

const statusKey = (s: string) => (CLOSED_STATUSES.includes(s) ? "Closed" : ORDER_STATUS[s] ? s : "Pending");

const PRODUCT_STATUS: Record<string, string> = {
  active: "bg-emerald-50 text-emerald-700 dark:bg-emerald-500/10 dark:text-emerald-400",
  pending: "bg-amber-50 text-amber-700 dark:bg-amber-500/10 dark:text-amber-400",
  sold: "bg-sky-50 text-sky-700 dark:bg-sky-500/10 dark:text-sky-400",
  inactive: "bg-gray-100 text-gray-600 dark:bg-white/[0.06] dark:text-gray-300",
  rejected: "bg-rose-50 text-rose-700 dark:bg-rose-500/10 dark:text-rose-400",
};

const card =
  "rounded-2xl border border-gray-200/70 bg-white shadow-[0_1px_2px_rgba(16,24,40,0.04)] dark:border-white/[0.06] dark:bg-gray-900";

/* ===================== SMALL COMPONENTS ===================== */
function Delta({ value }: { value: number | null }) {
  if (value === null)
    return (
      <span className="inline-flex items-center rounded-full bg-indigo-50 px-2 py-0.5 text-[11px] font-semibold text-indigo-600 dark:bg-indigo-500/10 dark:text-indigo-300">
        New
      </span>
    );
  if (Math.abs(value) < 0.05)
    return <span className="text-[11px] font-semibold text-gray-400">No change</span>;
  const up = value > 0;
  const Icon = up ? ArrowUpRight : ArrowDownRight;
  return (
    <span
      className={`inline-flex items-center gap-0.5 rounded-full px-2 py-0.5 text-[11px] font-semibold ${
        up
          ? "bg-emerald-50 text-emerald-600 dark:bg-emerald-500/10 dark:text-emerald-400"
          : "bg-rose-50 text-rose-600 dark:bg-rose-500/10 dark:text-rose-400"
      }`}
    >
      <Icon size={12} strokeWidth={2.5} />
      {Math.abs(value).toFixed(Math.abs(value) >= 10 ? 0 : 1)}%
    </span>
  );
}

function KpiCard({
  label,
  value,
  Icon,
  tone,
  delta,
  foot,
}: {
  label: string;
  value: string;
  Icon: typeof Wallet;
  tone: string;
  delta?: number | null;
  foot: string;
}) {
  return (
    <div className={`${card} group relative overflow-hidden p-5 transition hover:-translate-y-0.5 hover:shadow-lg hover:shadow-gray-200/60 dark:hover:shadow-black/30`}>
      <div className="flex items-start justify-between gap-3">
        <p className="text-[12px] font-semibold uppercase tracking-wider text-gray-500 dark:text-gray-400">{label}</p>
        <span className={`grid h-10 w-10 shrink-0 place-items-center rounded-xl ${tone}`}>
          <Icon size={19} />
        </span>
      </div>
      <p className="mt-2 truncate text-[26px] font-bold leading-tight tracking-tight text-gray-900 tabular-nums dark:text-white">{value}</p>
      <div className="mt-2 flex items-center gap-2">
        {delta !== undefined && <Delta value={delta} />}
        <span className="truncate text-xs text-gray-400">{foot}</span>
      </div>
    </div>
  );
}

function SectionHead({ title, sub, action }: { title: string; sub?: string; action?: React.ReactNode }) {
  return (
    <div className="mb-4 flex items-start justify-between gap-3">
      <div>
        <h2 className="text-[15px] font-bold text-gray-900 dark:text-white">{title}</h2>
        {sub && <p className="mt-0.5 text-xs text-gray-500 dark:text-gray-400">{sub}</p>}
      </div>
      {action}
    </div>
  );
}

function ViewAll({ to, label = "View all" }: { to: string; label?: string }) {
  return (
    <Link
      to={to}
      className="inline-flex shrink-0 items-center gap-1 rounded-lg px-2 py-1 text-xs font-semibold text-indigo-600 transition hover:bg-indigo-50 dark:text-indigo-400 dark:hover:bg-indigo-500/10"
    >
      {label} <ArrowRight size={13} />
    </Link>
  );
}

function Thumb({ src, alt }: { src?: string; alt: string }) {
  const [failed, setFailed] = useState(false);
  if (!src || failed)
    return (
      <span className="grid h-10 w-10 shrink-0 place-items-center rounded-lg bg-gray-100 text-gray-400 dark:bg-white/[0.06]">
        <ShoppingBag size={16} />
      </span>
    );
  return (
    <img
      src={src}
      alt={alt}
      loading="lazy"
      onError={() => setFailed(true)}
      className="h-10 w-10 shrink-0 rounded-lg border border-gray-100 object-cover dark:border-white/10"
    />
  );
}

/* Sales chart: real totals per day (7D/30D) or per week (90D), with hover tooltip */
function SalesChart({ buckets }: { buckets: { label: string; value: number; orders: number }[] }) {
  const [hover, setHover] = useState<number | null>(null);
  const w = 640;
  const h = 220;
  const padL = 8;
  const padR = 8;
  const padT = 16;
  const padB = 8;
  const max = Math.max(...buckets.map((b) => b.value), 1);
  const niceMax = max * 1.15;
  const n = buckets.length;
  const x = (i: number) => padL + (n === 1 ? (w - padL - padR) / 2 : (i / (n - 1)) * (w - padL - padR));
  const y = (v: number) => padT + (1 - v / niceMax) * (h - padT - padB);
  const line = buckets.map((b, i) => `${i ? "L" : "M"} ${x(i).toFixed(1)} ${y(b.value).toFixed(1)}`).join(" ");
  const area = `${line} L ${x(n - 1)} ${h - padB} L ${x(0)} ${h - padB} Z`;
  const step = n > 1 ? (w - padL - padR) / (n - 1) : w;
  const labelEvery = n > 14 ? Math.ceil(n / 7) : 1;
  const hb = hover !== null ? buckets[hover] : null;

  return (
    <div className="relative">
      {hb && hover !== null && (
        <div
          className="pointer-events-none absolute z-10 -translate-x-1/2 -translate-y-full rounded-xl border border-gray-200 bg-white px-3 py-2 text-xs shadow-lg dark:border-white/10 dark:bg-gray-800"
          style={{ left: `${(x(hover) / w) * 100}%`, top: `${(y(hb.value) / h) * 220}px`, marginTop: -10 }}
        >
          <p className="font-semibold text-gray-900 dark:text-white">{pkr(hb.value)}</p>
          <p className="whitespace-nowrap text-gray-500">
            {hb.label} · {hb.orders} order{hb.orders === 1 ? "" : "s"}
          </p>
        </div>
      )}
      <svg viewBox={`0 0 ${w} ${h}`} preserveAspectRatio="none" className="h-[220px] w-full overflow-visible" onMouseLeave={() => setHover(null)}>
        <defs>
          <linearGradient id="sellerSalesFill" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#6366f1" stopOpacity="0.28" />
            <stop offset="100%" stopColor="#6366f1" stopOpacity="0" />
          </linearGradient>
        </defs>
        {[0, 0.25, 0.5, 0.75, 1].map((t) => (
          <line
            key={t}
            x1={padL}
            x2={w - padR}
            y1={padT + t * (h - padT - padB)}
            y2={padT + t * (h - padT - padB)}
            className="stroke-gray-100 dark:stroke-white/[0.06]"
            strokeWidth={1}
            vectorEffect="non-scaling-stroke"
          />
        ))}
        <path d={area} fill="url(#sellerSalesFill)" />
        <path d={line} fill="none" stroke="#6366f1" strokeWidth={2.5} strokeLinejoin="round" strokeLinecap="round" vectorEffect="non-scaling-stroke" />
        {hover !== null && (
          <line x1={x(hover)} x2={x(hover)} y1={padT} y2={h - padB} className="stroke-indigo-300 dark:stroke-indigo-500/50" strokeDasharray="4 4" vectorEffect="non-scaling-stroke" />
        )}
        {buckets.map((_, i) => (
          <rect key={i} x={x(i) - step / 2} y={0} width={step} height={h} fill="transparent" onMouseEnter={() => setHover(i)} />
        ))}
      </svg>
      {hover !== null && hb && (
        <span
          className="pointer-events-none absolute h-3 w-3 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-white bg-indigo-600 shadow dark:border-gray-900"
          style={{ left: `${(x(hover) / w) * 100}%`, top: `${(y(hb.value) / h) * 220}px` }}
        />
      )}
      <div className="mt-2 flex justify-between text-[10.5px] font-medium text-gray-400">
        {buckets.map((b, i) => (
          <span key={i} className={i % labelEvery === 0 || i === n - 1 ? "" : "invisible"}>
            {b.label}
          </span>
        ))}
      </div>
    </div>
  );
}

function Skeleton() {
  const block = "animate-pulse rounded-2xl bg-gray-200/70 dark:bg-white/[0.06]";
  return (
    <div className="space-y-6">
      <div className={`${block} h-16 w-2/3`} />
      <div className="grid grid-cols-2 gap-4 xl:grid-cols-4">
        {[0, 1, 2, 3].map((i) => (
          <div key={i} className={`${block} h-[132px]`} />
        ))}
      </div>
      <div className="grid gap-6 xl:grid-cols-3">
        <div className={`${block} h-[330px] xl:col-span-2`} />
        <div className={`${block} h-[330px]`} />
      </div>
      <div className={`${block} h-[300px]`} />
    </div>
  );
}

/* ===================== MAIN ===================== */
export default function SellerDashboard() {
  const navigate = useNavigate();
  const [user, setUser] = useState<{ id: string; name?: string; seller_type?: string } | null>(null);
  const [products, setProducts] = useState<Product[]>([]);
  const [orders, setOrders] = useState<Order[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [loadError, setLoadError] = useState("");
  const [range, setRange] = useState<RangeKey>("30D");
  const [orderSearch, setOrderSearch] = useState("");
  const [lastUpdated, setLastUpdated] = useState<Date | null>(null);
  const refreshTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  const loadData = useCallback(async (sellerId: string, silent = false) => {
    if (silent) setRefreshing(true);
    else setLoading(true);
    setLoadError("");
    try {
      const token = localStorage.getItem("token") || "";
      const headers = { Authorization: `Bearer ${token}` };
      const [pRes, oRes] = await Promise.all([
        fetch(`${API_BASE}/products/seller/${sellerId}`, { headers }),
        fetch(`${API_BASE}/seller/orders`, { headers }),
      ]);
      const [pJson, oJson] = await Promise.all([pRes.json().catch(() => ({})), oRes.json().catch(() => ({}))]);
      if (!pRes.ok || !pJson.success) throw new Error(pJson.message || "Unable to load your products");
      if (!oRes.ok || !oJson.success) throw new Error(oJson.message || "Unable to load your orders");
      setProducts(Array.isArray(pJson.data) ? pJson.data : []);
      setOrders(Array.isArray(oJson.data) ? oJson.data : []);
      setLastUpdated(new Date());
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : "Unable to load seller dashboard");
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    let parsed: { id?: string; role?: string; name?: string; seller_type?: string } | null = null;
    try {
      parsed = JSON.parse(localStorage.getItem("user") || "null");
    } catch {
      parsed = null;
    }
    if (!parsed?.id) {
      navigate("/signin");
      return;
    }
    if (parsed.role !== "seller") {
      navigate("/buyer/dashboard");
      return;
    }
    const seller = { id: parsed.id, name: parsed.name, seller_type: parsed.seller_type };
    setUser(seller);
    void loadData(seller.id);

    // live updates: refresh quietly when orders/products change
    const disconnect = connectRealtime((event) => {
      if (!["orders", "order_items", "products", "notifications"].includes(event.type)) return;
      clearTimeout(refreshTimer.current);
      refreshTimer.current = setTimeout(() => void loadData(seller.id, true), 600);
    });
    return () => {
      clearTimeout(refreshTimer.current);
      disconnect();
    };
  }, [navigate, loadData]);

  /* ---------- derived numbers (all from real data) ---------- */
  const stats = useMemo(() => {
    const days = RANGE_DAYS[range];
    const now = Date.now();
    const start = now - days * DAY;
    const prevStart = start - days * DAY;

    const inRange = orders.filter((o) => orderTime(o) >= start);
    const inPrev = orders.filter((o) => orderTime(o) >= prevStart && orderTime(o) < start);
    const valid = (list: Order[]) => list.filter((o) => !isClosed(o));

    const sales = valid(inRange).reduce((s, o) => s + orderAmount(o), 0);
    const prevSales = valid(inPrev).reduce((s, o) => s + orderAmount(o), 0);
    const orderCount = valid(inRange).length;
    const prevOrderCount = valid(inPrev).length;
    const aov = orderCount ? sales / orderCount : 0;
    const prevAov = prevOrderCount ? prevSales / prevOrderCount : 0;

    const unitsSold = valid(inRange).reduce(
      (s, o) => s + (o.items || []).reduce((t, it) => t + Number(it.quantity || 0), 0),
      0
    );

    // chart buckets
    const weekly = days > 30;
    const bucketCount = weekly ? Math.ceil(days / 7) : days;
    const bucketSize = weekly ? 7 * DAY : DAY;
    const startOfToday = new Date();
    startOfToday.setHours(0, 0, 0, 0);
    const lastBucketEnd = startOfToday.getTime() + DAY;
    const buckets = Array.from({ length: bucketCount }, (_, i) => {
      const bEnd = lastBucketEnd - (bucketCount - 1 - i) * bucketSize;
      const bStart = bEnd - bucketSize;
      const d = new Date(bStart);
      const label = weekly
        ? d.toLocaleDateString("en-GB", { day: "numeric", month: "short" })
        : days === 7
          ? d.toLocaleDateString("en-GB", { weekday: "short" })
          : d.toLocaleDateString("en-GB", { day: "numeric", month: "short" });
      return { start: bStart, end: bEnd, label, value: 0, orders: 0 };
    });
    for (const o of valid(orders)) {
      const t = orderTime(o);
      const b = buckets.find((bk) => t >= bk.start && t < bk.end);
      if (b) {
        b.value += orderAmount(o);
        b.orders += 1;
      }
    }

    // pipeline (all time, current status)
    const pipeline: Record<string, number> = { Pending: 0, Processing: 0, Shipped: 0, Delivered: 0, Closed: 0 };
    for (const o of orders) pipeline[statusKey(o.status)] += 1;
    const delivered = pipeline.Delivered;
    const decided = orders.length - pipeline.Pending;
    const fulfilmentRate = decided > 0 ? (delivered / Math.max(1, decided)) * 100 : 0;

    // earnings
    const deliveredRevenue = orders.filter((o) => o.status === "Delivered").reduce((s, o) => s + orderAmount(o), 0);
    const settled = orders
      .filter((o) => o.status === "Delivered" && o.paymentStatus === "Paid")
      .reduce((s, o) => s + orderAmount(o), 0);
    const inProgress = orders
      .filter((o) => !isClosed(o) && !(o.status === "Delivered" && o.paymentStatus === "Paid"))
      .reduce((s, o) => s + orderAmount(o), 0);

    // products
    const active = products.filter((p) => p.status === "active").length;
    const underReview = products.filter((p) => p.status === "pending").length;
    const inactive = products.filter((p) => ["inactive", "rejected"].includes(p.status)).length;
    const lowStock = products.filter((p) => p.status === "active" && !p.is_auction && Number(p.stock ?? 1) <= 1);
    const totalViews = products.reduce((s, p) => s + Number(p.views || 0), 0);

    // top sellers in range
    const top = new Map<string, { name: string; image?: string; units: number; revenue: number }>();
    for (const o of valid(inRange)) {
      for (const it of o.items || []) {
        const key = it.productId || it.productName || "item";
        const row = top.get(key) || { name: it.productName || "Product", image: it.productImage, units: 0, revenue: 0 };
        row.units += Number(it.quantity || 0);
        row.revenue += Number(it.price || 0) * Number(it.quantity || 0);
        top.set(key, row);
      }
    }
    const topProducts = [...top.values()].sort((a, b) => b.revenue - a.revenue).slice(0, 5);
    const mostViewed = [...products].filter((p) => Number(p.views || 0) > 0).sort((a, b) => Number(b.views || 0) - Number(a.views || 0)).slice(0, 5);

    return {
      sales,
      salesDelta: pctChange(sales, prevSales),
      orderCount,
      ordersDelta: pctChange(orderCount, prevOrderCount),
      aov,
      aovDelta: pctChange(aov, prevAov),
      unitsSold,
      buckets,
      pipeline,
      fulfilmentRate,
      deliveredRevenue,
      settled,
      inProgress,
      active,
      underReview,
      inactive,
      lowStock,
      totalViews,
      topProducts,
      mostViewed,
    };
  }, [orders, products, range]);

  const recentOrders = useMemo(() => {
    const q = orderSearch.trim().toLowerCase();
    const list = [...orders].sort((a, b) => orderTime(b) - orderTime(a));
    const filtered = q
      ? list.filter(
          (o) =>
            (o.orderNumber || "").toLowerCase().includes(q) ||
            (o.customerName || "").toLowerCase().includes(q) ||
            (o.items || []).some((it) => (it.productName || "").toLowerCase().includes(q))
        )
      : list;
    return filtered.slice(0, 6);
  }, [orders, orderSearch]);

  if (loading) return <Skeleton />;

  const firstName = (user?.name || "Seller").split(" ")[0];
  const rangeLabel = range === "7D" ? "last 7 days" : range === "30D" ? "last 30 days" : "last 90 days";
  const pipelineTotal = orders.length;

  const attention = [
    stats.pipeline.Pending > 0 && {
      key: "pending",
      text: `${stats.pipeline.Pending} new order${stats.pipeline.Pending > 1 ? "s" : ""} waiting for you to accept`,
      to: "/seller/orders",
      cta: "Review orders",
      tone: "amber",
    },
    stats.pipeline.Processing > 0 && {
      key: "ship",
      text: `${stats.pipeline.Processing} order${stats.pipeline.Processing > 1 ? "s" : ""} ready to ship`,
      to: "/seller/orders",
      cta: "Ship now",
      tone: "sky",
    },
    stats.lowStock.length > 0 && {
      key: "stock",
      text: `${stats.lowStock.length} active listing${stats.lowStock.length > 1 ? "s are" : " is"} on the last item in stock`,
      to: "/seller/products?stock=low",
      cta: "Restock",
      tone: "rose",
    },
  ].filter(Boolean) as { key: string; text: string; to: string; cta: string; tone: string }[];

  const toneCls: Record<string, string> = {
    amber: "border-amber-200/80 bg-amber-50/70 text-amber-800 dark:border-amber-500/20 dark:bg-amber-500/10 dark:text-amber-300",
    sky: "border-sky-200/80 bg-sky-50/70 text-sky-800 dark:border-sky-500/20 dark:bg-sky-500/10 dark:text-sky-300",
    rose: "border-rose-200/80 bg-rose-50/70 text-rose-800 dark:border-rose-500/20 dark:bg-rose-500/10 dark:text-rose-300",
  };

  return (
    <div className="space-y-6 pb-10">
      {/* ========== HEADER ========== */}
      <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
        <div>
          <h1 className="text-[28px] font-bold tracking-tight text-gray-900 dark:text-white">
            {greeting()}, {firstName}
          </h1>
          <p className="mt-1 flex flex-wrap items-center gap-x-2 text-sm text-gray-500 dark:text-gray-400">
            {new Date().toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long", year: "numeric" })}
            <span className="text-gray-300 dark:text-gray-600">·</span>
            <span>Here's how your store is doing</span>
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex rounded-xl border border-gray-200 bg-white p-1 dark:border-white/10 dark:bg-gray-900" role="tablist" aria-label="Date range">
            {(Object.keys(RANGE_DAYS) as RangeKey[]).map((r) => (
              <button
                key={r}
                role="tab"
                aria-selected={range === r}
                onClick={() => setRange(r)}
                className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                  range === r
                    ? "bg-indigo-600 text-white shadow-sm shadow-indigo-500/30"
                    : "text-gray-500 hover:bg-gray-50 hover:text-gray-800 dark:text-gray-400 dark:hover:bg-white/5"
                }`}
              >
                {r}
              </button>
            ))}
          </div>
          <button
            onClick={() => user && void loadData(user.id, true)}
            disabled={refreshing}
            title={lastUpdated ? `Updated ${lastUpdated.toLocaleTimeString()}` : "Refresh"}
            aria-label="Refresh dashboard"
            className="grid h-10 w-10 place-items-center rounded-xl border border-gray-200 bg-white text-gray-500 transition hover:text-indigo-600 disabled:opacity-60 dark:border-white/10 dark:bg-gray-900"
          >
            <RefreshCw size={16} className={refreshing ? "animate-spin" : ""} />
          </button>
          <Link
            to="/welcome"
            className="inline-flex h-10 items-center gap-2 rounded-xl border border-gray-200 bg-white px-4 text-sm font-semibold text-gray-700 transition hover:border-gray-300 dark:border-white/10 dark:bg-gray-900 dark:text-gray-200"
          >
            <Store size={16} /> View store
          </Link>
          <Link
            to="/seller/add-product"
            className="inline-flex h-10 items-center gap-2 rounded-xl bg-indigo-600 px-4 text-sm font-semibold text-white shadow-md shadow-indigo-500/25 transition hover:bg-indigo-700 active:scale-[0.98]"
          >
            <Plus size={17} strokeWidth={2.5} /> Add product
          </Link>
        </div>
      </div>

      {loadError && (
        <div role="alert" className="flex items-center justify-between gap-3 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700 dark:border-rose-500/20 dark:bg-rose-500/10 dark:text-rose-300">
          <span className="flex items-center gap-2">
            <AlertTriangle size={16} /> {loadError}
          </span>
          <button onClick={() => user && void loadData(user.id)} className="font-semibold underline-offset-2 hover:underline">
            Try again
          </button>
        </div>
      )}

      {/* ========== NEEDS ATTENTION ========== */}
      {attention.length > 0 && (
        <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
          {attention.map((a) => (
            <Link key={a.key} to={a.to} className={`group flex items-center justify-between gap-3 rounded-xl border px-4 py-3 text-sm font-medium transition hover:shadow-sm ${toneCls[a.tone]}`}>
              <span className="flex items-center gap-2.5">
                <span className="relative flex h-2 w-2">
                  <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-current opacity-40" />
                  <span className="relative inline-flex h-2 w-2 rounded-full bg-current" />
                </span>
                {a.text}
              </span>
              <span className="flex shrink-0 items-center gap-0.5 text-xs font-bold">
                {a.cta} <ChevronRight size={14} className="transition group-hover:translate-x-0.5" />
              </span>
            </Link>
          ))}
        </div>
      )}

      {/* ========== KPI CARDS ========== */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <KpiCard label="Sales" value={pkr(stats.sales)} Icon={Wallet} tone="bg-indigo-50 text-indigo-600 dark:bg-indigo-500/10 dark:text-indigo-300" delta={stats.salesDelta} foot={`vs previous ${RANGE_DAYS[range]} days`} />
        <KpiCard label="Orders" value={String(stats.orderCount)} Icon={Receipt} tone="bg-sky-50 text-sky-600 dark:bg-sky-500/10 dark:text-sky-300" delta={stats.ordersDelta} foot={`${stats.unitsSold} unit${stats.unitsSold === 1 ? "" : "s"} sold`} />
        <KpiCard label="Avg. order value" value={pkr(stats.aov)} Icon={BarChart3} tone="bg-violet-50 text-violet-600 dark:bg-violet-500/10 dark:text-violet-300" delta={stats.aovDelta} foot={rangeLabel} />
        <KpiCard
          label="Active listings"
          value={`${stats.active}`}
          Icon={Boxes}
          tone="bg-emerald-50 text-emerald-600 dark:bg-emerald-500/10 dark:text-emerald-300"
          foot={`of ${products.length} total${stats.underReview ? ` · ${stats.underReview} in review` : ""}`}
        />
      </div>

      {/* ========== SALES CHART + PIPELINE ========== */}
      <div className="grid gap-6 xl:grid-cols-3">
        <section className={`${card} p-5 xl:col-span-2`}>
          <SectionHead
            title="Sales overview"
            sub={`Order value from non-cancelled orders · ${rangeLabel}`}
            action={
              <div className="text-right">
                <p className="text-lg font-bold text-gray-900 tabular-nums dark:text-white">{compactPkr(stats.sales)}</p>
                <p className="text-[11px] text-gray-400">{stats.orderCount} orders</p>
              </div>
            }
          />
          {stats.sales > 0 ? (
            <SalesChart buckets={stats.buckets} />
          ) : (
            <div className="grid h-[236px] place-items-center rounded-xl border border-dashed border-gray-200 text-center dark:border-white/10">
              <div>
                <BarChart3 className="mx-auto text-gray-300" size={28} />
                <p className="mt-2 text-sm font-medium text-gray-600 dark:text-gray-300">No sales in the {rangeLabel}</p>
                <p className="text-xs text-gray-400">Orders will appear here as soon as buyers check out.</p>
              </div>
            </div>
          )}
        </section>

        <section className={`${card} flex flex-col p-5`}>
          <SectionHead title="Order pipeline" sub="Where your orders are right now" action={<ViewAll to="/seller/orders" label="Manage" />} />
          {pipelineTotal > 0 ? (
            <>
              <div className="flex h-2.5 overflow-hidden rounded-full bg-gray-100 dark:bg-white/[0.06]">
                {Object.entries(stats.pipeline).map(([k, v]) =>
                  v > 0 ? <div key={k} className={`${ORDER_STATUS[k].bar} transition-all duration-700`} style={{ width: `${(v / pipelineTotal) * 100}%` }} title={`${ORDER_STATUS[k].label}: ${v}`} /> : null
                )}
              </div>
              <ul className="mt-4 space-y-1">
                {Object.entries(stats.pipeline).map(([k, v]) => {
                  const { label, Icon, chip } = ORDER_STATUS[k];
                  return (
                    <li key={k} className="flex items-center justify-between rounded-xl px-2 py-2 transition hover:bg-gray-50 dark:hover:bg-white/[0.03]">
                      <span className="flex items-center gap-3 text-sm text-gray-700 dark:text-gray-300">
                        <span className={`grid h-8 w-8 place-items-center rounded-lg ring-1 ring-inset ${chip}`}>
                          <Icon size={15} />
                        </span>
                        {label}
                      </span>
                      <span className="text-sm font-bold text-gray-900 tabular-nums dark:text-white">{v}</span>
                    </li>
                  );
                })}
              </ul>
              <div className="mt-auto flex items-center justify-between border-t border-gray-100 pt-4 text-xs dark:border-white/[0.06]">
                <span className="text-gray-500">Fulfilment rate</span>
                <span className="font-bold text-emerald-600 dark:text-emerald-400">{stats.fulfilmentRate.toFixed(0)}%</span>
              </div>
            </>
          ) : (
            <div className="grid flex-1 place-items-center py-10 text-center">
              <div>
                <Receipt className="mx-auto text-gray-300" size={28} />
                <p className="mt-2 text-sm text-gray-500">No orders yet</p>
              </div>
            </div>
          )}
        </section>
      </div>

      {/* ========== RECENT ORDERS ========== */}
      <section className={`${card} overflow-hidden`}>
        <div className="flex flex-col gap-3 border-b border-gray-100 p-5 sm:flex-row sm:items-center sm:justify-between dark:border-white/[0.06]">
          <div>
            <h2 className="text-[15px] font-bold text-gray-900 dark:text-white">Recent orders</h2>
            <p className="mt-0.5 text-xs text-gray-500 dark:text-gray-400">Latest orders containing your products</p>
          </div>
          <div className="flex items-center gap-2">
            <label className="relative">
              <Search size={15} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
              <input
                value={orderSearch}
                onChange={(e) => setOrderSearch(e.target.value)}
                placeholder="Search order, buyer, product…"
                className="h-9 w-full rounded-xl border border-gray-200 bg-gray-50 pl-9 pr-3 text-sm text-gray-800 outline-none transition placeholder:text-gray-400 focus:border-indigo-300 focus:bg-white focus:ring-4 focus:ring-indigo-500/10 sm:w-64 dark:border-white/10 dark:bg-white/[0.04] dark:text-gray-100"
              />
            </label>
            <ViewAll to="/seller/orders" />
          </div>
        </div>

        {recentOrders.length ? (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[720px] text-sm">
              <thead>
                <tr className="text-left text-[11px] font-semibold uppercase tracking-wider text-gray-400">
                  <th className="px-5 py-3">Order</th>
                  <th className="px-5 py-3">Product</th>
                  <th className="px-5 py-3">Buyer</th>
                  <th className="px-5 py-3 text-right">Amount</th>
                  <th className="px-5 py-3">Payment</th>
                  <th className="px-5 py-3">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100 dark:divide-white/[0.05]">
                {recentOrders.map((o) => {
                  const first = o.items?.[0];
                  const more = (o.items?.length || 0) - 1;
                  const st = ORDER_STATUS[statusKey(o.status)];
                  return (
                    <tr key={o.id} onClick={() => navigate("/seller/orders")} className="cursor-pointer transition hover:bg-gray-50/80 dark:hover:bg-white/[0.03]">
                      <td className="px-5 py-3.5">
                        <p className="font-semibold text-gray-900 dark:text-white">{o.orderNumber || `#${o.id.slice(0, 8)}`}</p>
                        <p className="text-xs text-gray-400">{timeAgo(o.orderDate)}</p>
                      </td>
                      <td className="px-5 py-3.5">
                        <div className="flex items-center gap-3">
                          <Thumb src={first?.productImage} alt={first?.productName || "Product"} />
                          <div className="min-w-0">
                            <p className="max-w-[220px] truncate font-medium text-gray-800 dark:text-gray-200">{first?.productName || "Product"}</p>
                            <p className="text-xs text-gray-400">
                              Qty {first?.quantity || 1}
                              {more > 0 ? ` · +${more} more` : ""}
                            </p>
                          </div>
                        </div>
                      </td>
                      <td className="px-5 py-3.5">
                        <p className="text-gray-700 dark:text-gray-300">{o.customerName || "Buyer"}</p>
                        {o.shippingCity && <p className="text-xs text-gray-400">{o.shippingCity}</p>}
                      </td>
                      <td className="px-5 py-3.5 text-right font-semibold text-gray-900 tabular-nums dark:text-white">{pkr(orderAmount(o))}</td>
                      <td className="px-5 py-3.5">
                        <span className={`text-xs font-semibold ${o.paymentStatus === "Paid" ? "text-emerald-600 dark:text-emerald-400" : o.paymentStatus === "Failed" ? "text-rose-600" : "text-gray-500"}`}>
                          {o.paymentStatus || "Pending"}
                        </span>
                        {o.paymentMethod && <p className="text-[11px] capitalize text-gray-400">{o.paymentMethod.replace(/_/g, " ")}</p>}
                      </td>
                      <td className="px-5 py-3.5">
                        <span className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-semibold ring-1 ring-inset ${st.chip}`}>
                          <span className={`h-1.5 w-1.5 rounded-full ${st.bar}`} />
                          {o.status}
                        </span>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="py-14 text-center">
            <Receipt className="mx-auto text-gray-300" size={30} />
            <p className="mt-2 text-sm font-medium text-gray-600 dark:text-gray-300">{orderSearch ? "No orders match your search" : "No orders yet"}</p>
            {!orderSearch && <p className="text-xs text-gray-400">Share your listings to get your first sale.</p>}
          </div>
        )}
      </section>

      {/* ========== TOP PRODUCTS · EARNINGS · INVENTORY ========== */}
      <div className="grid gap-6 lg:grid-cols-2 xl:grid-cols-3">
        <section className={`${card} p-5`}>
          <SectionHead
            title={stats.topProducts.length ? "Best sellers" : "Most viewed"}
            sub={stats.topProducts.length ? `By sales · ${rangeLabel}` : "Listings buyers look at most"}
            action={<ViewAll to="/seller/analytics" label="Analytics" />}
          />
          {stats.topProducts.length ? (
            <ul className="space-y-3">
              {stats.topProducts.map((p, i) => (
                <li key={p.name + i} className="flex items-center gap-3">
                  <span className="w-4 text-xs font-bold text-gray-300">{i + 1}</span>
                  <Thumb src={p.image} alt={p.name} />
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-medium text-gray-800 dark:text-gray-200">{p.name}</p>
                    <p className="text-xs text-gray-400">{p.units} sold</p>
                  </div>
                  <p className="text-sm font-semibold text-gray-900 tabular-nums dark:text-white">{compactPkr(p.revenue)}</p>
                </li>
              ))}
            </ul>
          ) : stats.mostViewed.length ? (
            <ul className="space-y-3">
              {stats.mostViewed.map((p, i) => (
                <li key={p.id} className="flex items-center gap-3">
                  <span className="w-4 text-xs font-bold text-gray-300">{i + 1}</span>
                  <Thumb src={p.images?.[0]} alt={p.title} />
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-medium text-gray-800 dark:text-gray-200">{p.title}</p>
                    <p className="text-xs text-gray-400">{pkr(Number(p.price))}</p>
                  </div>
                  <span className="flex items-center gap-1 text-sm font-semibold text-gray-700 dark:text-gray-300">
                    <Eye size={14} className="text-gray-400" /> {Number(p.views || 0).toLocaleString()}
                  </span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="py-8 text-center text-sm text-gray-400">No sales or views yet.</p>
          )}
        </section>

        <section className={`${card} p-5`}>
          <SectionHead title="Earnings" sub="From all your orders" action={<ViewAll to="/seller/earnings" label="Details" />} />
          <div className="rounded-xl bg-gradient-to-br from-indigo-600 to-violet-600 p-4 text-white shadow-lg shadow-indigo-500/20">
            <p className="text-xs font-medium text-indigo-100">Settled (delivered & paid)</p>
            <p className="mt-1 text-2xl font-bold tabular-nums">{pkr(stats.settled)}</p>
          </div>
          <dl className="mt-4 space-y-3 text-sm">
            <div className="flex items-center justify-between">
              <dt className="flex items-center gap-2 text-gray-500"><Clock3 size={15} className="text-amber-500" /> Pending payout</dt>
              <dd className="font-semibold text-gray-900 tabular-nums dark:text-white">{pkr(stats.inProgress)}</dd>
            </div>
            <div className="flex items-center justify-between">
              <dt className="flex items-center gap-2 text-gray-500"><CheckCircle2 size={15} className="text-emerald-500" /> Delivered order value</dt>
              <dd className="font-semibold text-gray-900 tabular-nums dark:text-white">{pkr(stats.deliveredRevenue)}</dd>
            </div>
            <div className="flex items-center justify-between">
              <dt className="flex items-center gap-2 text-gray-500"><Eye size={15} className="text-sky-500" /> Total listing views</dt>
              <dd className="font-semibold text-gray-900 tabular-nums dark:text-white">{stats.totalViews.toLocaleString()}</dd>
            </div>
          </dl>
        </section>

        <section className={`${card} p-5 lg:col-span-2 xl:col-span-1`}>
          <SectionHead title="Inventory" sub="Your listings at a glance" action={<ViewAll to="/seller/products" label="Manage" />} />
          <div className="grid grid-cols-3 gap-2">
            {[
              { label: "Active", value: stats.active, cls: "text-emerald-600 dark:text-emerald-400" },
              { label: "In review", value: stats.underReview, cls: "text-amber-600 dark:text-amber-400" },
              { label: "Inactive", value: stats.inactive, cls: "text-gray-500" },
            ].map((s) => (
              <div key={s.label} className="rounded-xl bg-gray-50 px-3 py-2.5 text-center dark:bg-white/[0.04]">
                <p className={`text-xl font-bold tabular-nums ${s.cls}`}>{s.value}</p>
                <p className="text-[11px] font-medium text-gray-500">{s.label}</p>
              </div>
            ))}
          </div>
          {products.length ? (
            <ul className="mt-4 space-y-2.5">
              {products.slice(0, 4).map((p) => (
                <li key={p.id} className="flex items-center gap-3">
                  <Thumb src={p.images?.[0]} alt={p.title} />
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-medium text-gray-800 dark:text-gray-200">{p.title}</p>
                    <p className="text-xs text-gray-400">
                      {pkr(Number(p.price))}
                      {!p.is_auction && p.stock !== undefined ? ` · ${p.stock} in stock` : p.is_auction ? " · Auction" : ""}
                    </p>
                  </div>
                  <span className={`rounded-full px-2 py-0.5 text-[11px] font-semibold capitalize ${PRODUCT_STATUS[p.status] || PRODUCT_STATUS.inactive}`}>
                    {p.status === "pending" ? "In review" : p.status}
                  </span>
                </li>
              ))}
            </ul>
          ) : (
            <div className="mt-4 rounded-xl border border-dashed border-gray-200 p-6 text-center dark:border-white/10">
              <p className="text-sm text-gray-500">You haven't listed anything yet.</p>
              <Link to="/seller/add-product" className="mt-3 inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-indigo-700">
                <Plus size={14} /> List your first product
              </Link>
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
