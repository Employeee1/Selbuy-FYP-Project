import { useCallback, useEffect, useMemo, useState } from "react";
import Chart from "react-apexcharts";
import type { ApexOptions } from "apexcharts";
import {
  ArrowDownRight,
  ArrowUpRight,
  BarChart3,
  CircleDollarSign,
  Eye,
  Package,
  Receipt,
  RefreshCw,
  ShoppingBag,
  TrendingUp,
} from "lucide-react";
import { API_BASE } from "../lib/api";
import LoadingState from "../components/common/LoadingState";
import { useTheme } from "../context/ThemeContext";

type Product = {
  id: string;
  title: string;
  price?: number;
  views?: number;
  status?: string;
  images?: string[];
  stock?: number;
};

type OrderItem = {
  id?: string;
  productId?: string;
  product_id?: string;
  productName?: string;
  quantity?: number;
  price?: number;
};

type Order = {
  id: string;
  status?: string;
  totalAmount?: number;
  total_amount?: number;
  orderDate?: string;
  created_at?: string;
  items?: OrderItem[];
};

type RangeKey = "7d" | "30d" | "90d" | "all";

const RANGES: { key: RangeKey; label: string; days: number | null }[] = [
  { key: "7d", label: "7 days", days: 7 },
  { key: "30d", label: "30 days", days: 30 },
  { key: "90d", label: "90 days", days: 90 },
  { key: "all", label: "All time", days: null },
];

const DAY = 86_400_000;
const DELIVERED = ["Delivered", "Completed"];
const CANCELLED = ["Cancelled", "Rejected", "Returned"];

const STATUS_COLORS: Record<string, string> = {
  Pending: "#f59e0b",
  Processing: "#3b82f6",
  Shipped: "#6366f1",
  Delivered: "#10b981",
  Completed: "#10b981",
  Cancelled: "#ef4444",
  Rejected: "#f43f5e",
  Returned: "#f97316",
};

const money = (value: number) =>
  new Intl.NumberFormat("en-PK", { style: "currency", currency: "PKR", maximumFractionDigits: 0 }).format(value || 0);

const compactMoney = (value: number) =>
  "Rs " + new Intl.NumberFormat("en-PK", { notation: "compact", maximumFractionDigits: 1 }).format(value || 0);

const amountOf = (o: Order) => Number(o.totalAmount ?? o.total_amount ?? 0) || 0;
const dateOf = (o: Order) => {
  const t = new Date(o.orderDate || o.created_at || "").getTime();
  return Number.isFinite(t) ? t : 0;
};

function pctChange(current: number, previous: number): number | null {
  if (previous === 0) return current === 0 ? 0 : null;
  return ((current - previous) / previous) * 100;
}

function summarize(list: Order[]) {
  const gross = list.reduce((s, o) => s + amountOf(o), 0);
  const delivered = list.filter((o) => DELIVERED.includes(o.status || ""));
  const revenue = delivered.reduce((s, o) => s + amountOf(o), 0);
  const valid = list.filter((o) => !CANCELLED.includes(o.status || ""));
  return {
    orders: list.length,
    gross,
    revenue,
    delivered: delivered.length,
    aov: valid.length ? valid.reduce((s, o) => s + amountOf(o), 0) / valid.length : 0,
  };
}

/* ───────────────────────── small UI pieces ───────────────────────── */

const card =
  "rounded-2xl border border-slate-200 bg-white shadow-sm dark:border-white/10 dark:bg-gray-900/80 dark:backdrop-blur";

function Trend({ value }: { value: number | null | undefined }) {
  if (value === undefined) return null;
  if (value === null)
    return (
      <span className="inline-flex items-center gap-0.5 rounded-full bg-emerald-50 px-2 py-0.5 text-[11px] font-semibold text-emerald-600 dark:bg-emerald-500/10 dark:text-emerald-400">
        <ArrowUpRight size={12} /> New
      </span>
    );
  const up = value >= 0;
  return (
    <span
      className={`inline-flex items-center gap-0.5 rounded-full px-2 py-0.5 text-[11px] font-semibold ${
        up
          ? "bg-emerald-50 text-emerald-600 dark:bg-emerald-500/10 dark:text-emerald-400"
          : "bg-rose-50 text-rose-600 dark:bg-rose-500/10 dark:text-rose-400"
      }`}
    >
      {up ? <ArrowUpRight size={12} /> : <ArrowDownRight size={12} />}
      {Math.abs(value).toFixed(1)}%
    </span>
  );
}

function KpiCard({
  label,
  value,
  hint,
  trend,
  Icon,
  accent,
}: {
  label: string;
  value: string;
  hint: string;
  trend?: number | null;
  Icon: typeof Package;
  accent: string;
}) {
  return (
    <article className={`${card} group relative overflow-hidden p-5 transition hover:-translate-y-0.5 hover:shadow-md`}>
      <div className={`pointer-events-none absolute -right-8 -top-8 h-24 w-24 rounded-full opacity-20 blur-2xl ${accent}`} />
      <div className="flex items-start justify-between">
        <div className={`grid h-10 w-10 place-items-center rounded-xl text-white shadow-sm ${accent}`}>
          <Icon size={18} />
        </div>
        <Trend value={trend} />
      </div>
      <p className="mt-4 text-[12px] font-medium uppercase tracking-wider text-slate-500 dark:text-slate-400">{label}</p>
      <p className="mt-1 text-2xl font-bold tracking-tight text-slate-900 dark:text-white">{value}</p>
      <p className="mt-1 text-xs text-slate-400 dark:text-slate-500">{hint}</p>
    </article>
  );
}

function Empty({ text }: { text: string }) {
  return (
    <div className="grid h-full min-h-[180px] place-items-center rounded-xl border border-dashed border-slate-200 text-sm text-slate-400 dark:border-white/10 dark:text-slate-500">
      {text}
    </div>
  );
}

/* ───────────────────────────── page ───────────────────────────── */

export default function SellerAnalytics() {
  const { theme } = useTheme();
  const dark = theme === "dark";

  const [products, setProducts] = useState<Product[]>([]);
  const [orders, setOrders] = useState<Order[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState("");
  const [range, setRange] = useState<RangeKey>("30d");
  const [updatedAt, setUpdatedAt] = useState<Date | null>(null);

  const load = useCallback(async () => {
    try {
      setError("");
      const stored = JSON.parse(localStorage.getItem("user") || "{}");
      const sellerId = stored.id || stored.user_id;
      const token = localStorage.getItem("token") || "";
      const headers = { Authorization: `Bearer ${token}` };
      const [productsResponse, ordersResponse] = await Promise.all([
        fetch(`${API_BASE}/products/seller/${sellerId}`, { headers }),
        fetch(`${API_BASE}/seller/orders`, { headers }),
      ]);
      const [productsJson, ordersJson] = await Promise.all([productsResponse.json(), ordersResponse.json()]);
      if (!productsResponse.ok || !productsJson.success) throw new Error(productsJson.message || "Unable to load products");
      if (!ordersResponse.ok || !ordersJson.success) throw new Error(ordersJson.message || "Unable to load orders");
      setProducts(Array.isArray(productsJson.data) ? productsJson.data : []);
      setOrders(Array.isArray(ordersJson.data) ? ordersJson.data : []);
      setUpdatedAt(new Date());
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : "Unable to load analytics");
    }
  }, []);

  useEffect(() => {
    void load().finally(() => setLoading(false));
  }, [load]);

  const refresh = async () => {
    setRefreshing(true);
    await load();
    setRefreshing(false);
  };

  const days = RANGES.find((r) => r.key === range)?.days ?? null;

  /* orders in the selected range + the previous range (for trends) */
  const { current, previous, start } = useMemo(() => {
    const now = Date.now();
    if (days === null) {
      const first = orders.reduce((m, o) => (dateOf(o) && dateOf(o) < m ? dateOf(o) : m), now);
      return { current: orders, previous: null as Order[] | null, start: first - DAY };
    }
    const from = now - days * DAY;
    const prevFrom = from - days * DAY;
    return {
      current: orders.filter((o) => dateOf(o) >= from),
      previous: orders.filter((o) => dateOf(o) >= prevFrom && dateOf(o) < from),
      start: from,
    };
  }, [orders, days]);

  const stats = useMemo(() => summarize(current), [current]);
  const prevStats = useMemo(() => (previous ? summarize(previous) : null), [previous]);
  const trend = (k: keyof ReturnType<typeof summarize>) => (prevStats ? pctChange(stats[k], prevStats[k]) : undefined);

  const productStats = useMemo(() => {
    const active = products.filter((p) => p.status === "active").length;
    const views = products.reduce((s, p) => s + Number(p.views || 0), 0);
    return { active, total: products.length, views };
  }, [products]);

  /* revenue time series (daily for ≤30d, weekly otherwise) */
  const series = useMemo(() => {
    const bucket = days !== null && days <= 30 ? DAY : 7 * DAY;
    const startDay = new Date(start);
    startDay.setHours(0, 0, 0, 0);
    const begin = startDay.getTime();
    const count = Math.max(1, Math.ceil((Date.now() - begin) / bucket));
    const gross = new Array(count).fill(0);
    const delivered = new Array(count).fill(0);
    current.forEach((o) => {
      const i = Math.min(count - 1, Math.max(0, Math.floor((dateOf(o) - begin) / bucket)));
      gross[i] += amountOf(o);
      if (DELIVERED.includes(o.status || "")) delivered[i] += amountOf(o);
    });
    const labels = Array.from({ length: count }, (_, i) => begin + i * bucket);
    return { labels, gross, delivered };
  }, [current, start, days]);

  /* order status breakdown */
  const statusBreakdown = useMemo(() => {
    const map = new Map<string, number>();
    current.forEach((o) => map.set(o.status || "Pending", (map.get(o.status || "Pending") || 0) + 1));
    return [...map.entries()].sort((a, b) => b[1] - a[1]);
  }, [current]);

  /* per-product performance (views from product, orders/revenue from order items) */
  const topProducts = useMemo(() => {
    const perf = new Map<string, { units: number; revenue: number }>();
    const byName = new Map<string, string>(products.map((p) => [(p.title || "").trim().toLowerCase(), p.id]));
    current.forEach((o) => {
      if (CANCELLED.includes(o.status || "")) return;
      (o.items || []).forEach((it) => {
        const id = it.productId || it.product_id || byName.get((it.productName || "").trim().toLowerCase()) || "";
        if (!id) return;
        const row = perf.get(id) || { units: 0, revenue: 0 };
        row.units += Number(it.quantity || 0);
        row.revenue += Number(it.price || 0) * Number(it.quantity || 0);
        perf.set(id, row);
      });
    });
    const maxViews = Math.max(1, ...products.map((p) => Number(p.views || 0)));
    return products
      .map((p) => {
        const views = Number(p.views || 0);
        const pr = perf.get(p.id) || { units: 0, revenue: 0 };
        return { ...p, views, ...pr, share: (views / maxViews) * 100, conv: views ? (pr.units / views) * 100 : 0 };
      })
      .sort((a, b) => b.revenue - a.revenue || b.views - a.views)
      .slice(0, 6);
  }, [products, current]);

  /* funnel */
  const funnel = useMemo(() => {
    const views = productStats.views;
    const placed = current.filter((o) => !CANCELLED.includes(o.status || "")).length;
    const delivered = stats.delivered;
    return [
      { label: "Product views", value: views, rate: 100 },
      { label: "Orders placed", value: placed, rate: views ? (placed / views) * 100 : 0 },
      { label: "Delivered", value: delivered, rate: placed ? (delivered / placed) * 100 : 0 },
    ];
  }, [productStats.views, current, stats.delivered]);

  if (loading) {
    return <LoadingState variant="cards" rows={4} label="Loading your analytics…" className="mx-auto max-w-7xl" />;
  }

  /* ───────── chart configs ───────── */
  const axisColor = dark ? "#64748b" : "#94a3b8";
  const gridColor = dark ? "rgba(255,255,255,0.06)" : "#f1f5f9";
  const daily = days !== null && days <= 30;

  const areaOptions: ApexOptions = {
    chart: { type: "area", toolbar: { show: false }, zoom: { enabled: false }, fontFamily: "inherit", background: "transparent" },
    theme: { mode: dark ? "dark" : "light" },
    colors: ["#6366f1", "#10b981"],
    stroke: { curve: "smooth", width: 2.5 },
    fill: { type: "gradient", gradient: { shadeIntensity: 1, opacityFrom: 0.35, opacityTo: 0.02, stops: [0, 95] } },
    dataLabels: { enabled: false },
    grid: { borderColor: gridColor, strokeDashArray: 4, padding: { left: 8, right: 8 } },
    legend: { show: false },
    xaxis: {
      type: "datetime",
      categories: series.labels,
      labels: { style: { colors: axisColor }, datetimeUTC: false, format: daily ? "dd MMM" : "dd MMM" },
      axisBorder: { show: false },
      axisTicks: { show: false },
      tooltip: { enabled: false },
    },
    yaxis: { labels: { style: { colors: axisColor }, formatter: (v) => compactMoney(v) } },
    tooltip: {
      theme: dark ? "dark" : "light",
      x: { format: daily ? "dd MMM yyyy" : "'Week of' dd MMM" },
      y: { formatter: (v) => money(v) },
    },
  };

  const donutOptions: ApexOptions = {
    chart: { type: "donut", fontFamily: "inherit", background: "transparent" },
    theme: { mode: dark ? "dark" : "light" },
    labels: statusBreakdown.map(([s]) => s),
    colors: statusBreakdown.map(([s]) => STATUS_COLORS[s] || "#94a3b8"),
    stroke: { width: 0 },
    dataLabels: { enabled: false },
    legend: { show: false },
    tooltip: { theme: dark ? "dark" : "light" },
    plotOptions: {
      pie: {
        donut: {
          size: "74%",
          labels: {
            show: true,
            name: { color: axisColor, fontSize: "12px" },
            value: { color: dark ? "#fff" : "#0f172a", fontSize: "24px", fontWeight: 700 },
            total: { show: true, label: "Orders", color: axisColor, formatter: () => String(stats.orders) },
          },
        },
      },
    },
  };

  const rangeLabel = RANGES.find((r) => r.key === range)?.label.toLowerCase();
  const vsText = prevStats ? `vs previous ${rangeLabel}` : "all time";

  return (
    <main className="mx-auto max-w-7xl space-y-6 p-4 sm:p-6 lg:p-8">
      {/* header */}
      <header className="flex flex-col gap-4 md:flex-row md:items-end md:justify-between">
        <div>
          <div className="mb-2 flex items-center gap-2 text-xs font-bold uppercase tracking-[0.16em] text-indigo-600 dark:text-indigo-400">
            <BarChart3 size={15} /> Seller analytics
          </div>
          <h1 className="text-3xl font-bold tracking-tight text-slate-900 dark:text-white">Performance overview</h1>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
            Sales, orders and product engagement for your store
            {updatedAt && <> · updated {updatedAt.toLocaleTimeString("en-PK", { hour: "2-digit", minute: "2-digit" })}</>}
          </p>
        </div>

        <div className="flex items-center gap-2">
          <div className="inline-flex rounded-xl border border-slate-200 bg-white p-1 dark:border-white/10 dark:bg-gray-900">
            {RANGES.map((r) => (
              <button
                key={r.key}
                type="button"
                onClick={() => setRange(r.key)}
                className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                  range === r.key
                    ? "bg-indigo-600 text-white shadow-sm"
                    : "text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-white"
                }`}
              >
                {r.label}
              </button>
            ))}
          </div>
          <button
            type="button"
            onClick={refresh}
            disabled={refreshing}
            aria-label="Refresh analytics"
            className="grid h-9 w-9 place-items-center rounded-xl border border-slate-200 bg-white text-slate-500 transition hover:text-indigo-600 disabled:opacity-60 dark:border-white/10 dark:bg-gray-900 dark:text-slate-400 dark:hover:text-white"
          >
            <RefreshCw size={15} className={refreshing ? "animate-spin" : ""} />
          </button>
        </div>
      </header>

      {error && (
        <p role="alert" className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700 dark:border-rose-500/30 dark:bg-rose-500/10 dark:text-rose-300">
          {error}
        </p>
      )}

      {/* KPIs */}
      <section className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <KpiCard label="Gross sales" value={money(stats.gross)} hint={vsText} trend={trend("gross")} Icon={CircleDollarSign} accent="bg-gradient-to-br from-indigo-500 to-violet-600" />
        <KpiCard label="Delivered revenue" value={money(stats.revenue)} hint={vsText} trend={trend("revenue")} Icon={TrendingUp} accent="bg-gradient-to-br from-emerald-500 to-teal-600" />
        <KpiCard label="Orders" value={stats.orders.toLocaleString("en-PK")} hint={`${stats.delivered} delivered · ${vsText}`} trend={trend("orders")} Icon={ShoppingBag} accent="bg-gradient-to-br from-sky-500 to-blue-600" />
        <KpiCard label="Avg. order value" value={money(stats.aov)} hint={vsText} trend={trend("aov")} Icon={Receipt} accent="bg-gradient-to-br from-amber-500 to-orange-600" />
      </section>

      {/* revenue chart + status donut */}
      <section className="grid gap-4 lg:grid-cols-3">
        <article className={`${card} p-5 lg:col-span-2`}>
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <h2 className="font-semibold text-slate-900 dark:text-white">Revenue trend</h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">{daily ? "Daily" : "Weekly"} totals · {rangeLabel}</p>
            </div>
            <div className="flex items-center gap-4 text-xs text-slate-500 dark:text-slate-400">
              <span className="flex items-center gap-1.5"><span className="h-2 w-2 rounded-full bg-indigo-500" />Gross</span>
              <span className="flex items-center gap-1.5"><span className="h-2 w-2 rounded-full bg-emerald-500" />Delivered</span>
            </div>
          </div>
          <div className="mt-2 -mx-2">
            {stats.orders === 0 ? (
              <div className="px-2 pt-2"><Empty text="No orders in this period yet" /></div>
            ) : (
              <Chart
                key={`${range}-${theme}`}
                type="area"
                height={290}
                options={areaOptions}
                series={[
                  { name: "Gross", data: series.gross },
                  { name: "Delivered", data: series.delivered },
                ]}
              />
            )}
          </div>
        </article>

        <article className={`${card} p-5`}>
          <h2 className="font-semibold text-slate-900 dark:text-white">Order status</h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">Breakdown · {rangeLabel}</p>
          {statusBreakdown.length === 0 ? (
            <div className="mt-4"><Empty text="No orders yet" /></div>
          ) : (
            <>
              <Chart key={`d-${range}-${theme}`} type="donut" height={210} options={donutOptions} series={statusBreakdown.map(([, n]) => n)} />
              <ul className="mt-2 space-y-2">
                {statusBreakdown.map(([s, n]) => (
                  <li key={s} className="flex items-center justify-between text-sm">
                    <span className="flex items-center gap-2 text-slate-600 dark:text-slate-300">
                      <span className="h-2.5 w-2.5 rounded-full" style={{ background: STATUS_COLORS[s] || "#94a3b8" }} />
                      {s}
                    </span>
                    <span className="font-semibold text-slate-900 dark:text-white">
                      {n} <span className="ml-1 text-xs font-normal text-slate-400">{((n / stats.orders) * 100).toFixed(0)}%</span>
                    </span>
                  </li>
                ))}
              </ul>
            </>
          )}
        </article>
      </section>

      {/* funnel + catalogue */}
      <section className="grid gap-4 lg:grid-cols-3">
        <article className={`${card} p-5 lg:col-span-2`}>
          <h2 className="font-semibold text-slate-900 dark:text-white">Conversion funnel</h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">From product views to delivered orders</p>
          <div className="mt-5 grid gap-3 sm:grid-cols-3">
            {funnel.map((step, i) => (
              <div key={step.label} className="relative rounded-xl border border-slate-100 bg-slate-50/60 p-4 dark:border-white/5 dark:bg-white/[0.03]">
                <p className="text-xs font-medium text-slate-500 dark:text-slate-400">{step.label}</p>
                <p className="mt-1 text-2xl font-bold text-slate-900 dark:text-white">{step.value.toLocaleString("en-PK")}</p>
                <div className="mt-3 h-1.5 overflow-hidden rounded-full bg-slate-200 dark:bg-white/10">
                  <div
                    className="h-full rounded-full bg-gradient-to-r from-indigo-500 to-violet-500 transition-all duration-700"
                    style={{ width: `${i === 0 ? (step.value ? 100 : 0) : Math.min(100, step.rate)}%` }}
                  />
                </div>
                <p className="mt-2 text-[11px] text-slate-400">
                  {i === 0 ? "All-time product views" : `${step.rate.toFixed(1)}% of previous step`}
                </p>
              </div>
            ))}
          </div>
        </article>

        <article className={`${card} p-5`}>
          <h2 className="font-semibold text-slate-900 dark:text-white">Catalogue</h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">Your listings at a glance</p>
          <div className="mt-5 grid grid-cols-2 gap-3">
            <div className="rounded-xl bg-indigo-50 p-4 dark:bg-indigo-500/10">
              <Package size={16} className="text-indigo-600 dark:text-indigo-400" />
              <p className="mt-2 text-2xl font-bold text-slate-900 dark:text-white">{productStats.active}</p>
              <p className="text-xs text-slate-500 dark:text-slate-400">Active of {productStats.total}</p>
            </div>
            <div className="rounded-xl bg-sky-50 p-4 dark:bg-sky-500/10">
              <Eye size={16} className="text-sky-600 dark:text-sky-400" />
              <p className="mt-2 text-2xl font-bold text-slate-900 dark:text-white">{productStats.views.toLocaleString("en-PK")}</p>
              <p className="text-xs text-slate-500 dark:text-slate-400">Total views</p>
            </div>
          </div>
          <p className="mt-4 text-xs text-slate-500 dark:text-slate-400">
            Avg. <span className="font-semibold text-slate-800 dark:text-slate-200">
              {productStats.total ? (productStats.views / productStats.total).toFixed(1) : "0"}
            </span> views per listing
          </p>
        </article>
      </section>

      {/* top products table */}
      <section className={`${card} overflow-hidden`}>
        <div className="flex items-center justify-between px-5 pb-3 pt-5">
          <div>
            <h2 className="font-semibold text-slate-900 dark:text-white">Top products</h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">Ranked by revenue, then views · {rangeLabel}</p>
          </div>
        </div>
        {topProducts.length === 0 ? (
          <div className="px-5 pb-5"><Empty text="No products yet" /></div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[640px] text-sm">
              <thead>
                <tr className="border-y border-slate-100 bg-slate-50/70 text-left text-[11px] uppercase tracking-wider text-slate-500 dark:border-white/5 dark:bg-white/[0.02] dark:text-slate-400">
                  <th className="px-5 py-3 font-semibold">Product</th>
                  <th className="px-5 py-3 font-semibold">Views</th>
                  <th className="px-5 py-3 text-right font-semibold">Units sold</th>
                  <th className="px-5 py-3 text-right font-semibold">Conversion</th>
                  <th className="px-5 py-3 text-right font-semibold">Revenue</th>
                </tr>
              </thead>
              <tbody>
                {topProducts.map((p, i) => (
                  <tr key={p.id} className="border-b border-slate-100 last:border-0 transition hover:bg-slate-50/60 dark:border-white/5 dark:hover:bg-white/[0.02]">
                    <td className="px-5 py-3">
                      <div className="flex items-center gap-3">
                        <span className="w-4 text-xs font-semibold text-slate-400">{i + 1}</span>
                        {p.images?.[0] ? (
                          <img src={p.images[0]} alt="" className="h-9 w-9 rounded-lg object-cover" />
                        ) : (
                          <span className="grid h-9 w-9 place-items-center rounded-lg bg-slate-100 text-slate-400 dark:bg-white/5"><Package size={15} /></span>
                        )}
                        <div className="min-w-0">
                          <p className="max-w-[220px] truncate font-medium text-slate-900 dark:text-white">{p.title}</p>
                          <p className="text-xs text-slate-400">{p.price ? money(Number(p.price)) : "—"}</p>
                        </div>
                      </div>
                    </td>
                    <td className="px-5 py-3">
                      <div className="flex items-center gap-3">
                        <div className="h-1.5 w-24 overflow-hidden rounded-full bg-slate-100 dark:bg-white/10">
                          <div className="h-full rounded-full bg-sky-500" style={{ width: `${p.share}%` }} />
                        </div>
                        <span className="text-slate-700 dark:text-slate-300">{p.views.toLocaleString("en-PK")}</span>
                      </div>
                    </td>
                    <td className="px-5 py-3 text-right text-slate-700 dark:text-slate-300">{p.units}</td>
                    <td className="px-5 py-3 text-right text-slate-700 dark:text-slate-300">{p.conv.toFixed(1)}%</td>
                    <td className="px-5 py-3 text-right font-semibold text-slate-900 dark:text-white">{money(p.revenue)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </main>
  );
}
