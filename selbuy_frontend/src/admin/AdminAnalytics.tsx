import { useCallback, useEffect, useMemo, useState } from "react";
import { ArrowDownRight, ArrowUpRight, BarChart3, Percent, ShoppingCart, Users, Wallet } from "lucide-react";
import { adminFetch, card, EmptyState, KpiCard, Notice, PageHeader, pkr, RefreshButton, SectionHead, titleCase } from "./ui";

/* ============================================================
   ADMIN · ANALYTICS — marketplace health from /admin/analytics
   and listing counts per category from /admin/categories
   ============================================================ */

type Analytics = {
  users: number;
  buyers: number;
  sellers: number;
  administrators: number;
  userRoles?: Record<string, number>;
  userStatuses?: Record<string, number>;
  products: number;
  productStatuses: Record<string, number>;
  orders: number;
  orderStatuses: Record<string, number>;
  grossRevenue: number;
  monthlyTrends: { month: string; users: number; products: number; orders: number }[];
};

const REVENUE_STATUSES = ["confirmed", "processing", "shipped", "delivered"];

function Growth({ now, prev }: { now: number; prev: number }) {
  if (!prev && !now) return <span className="text-xs text-gray-400">No activity</span>;
  if (!prev) return <span className="text-xs font-semibold text-indigo-600 dark:text-indigo-400">New this month</span>;
  const pct = ((now - prev) / prev) * 100;
  const up = pct >= 0;
  const Icon = up ? ArrowUpRight : ArrowDownRight;
  return (
    <span className={`inline-flex items-center gap-0.5 text-xs font-semibold ${up ? "text-emerald-600 dark:text-emerald-400" : "text-rose-600 dark:text-rose-400"}`}>
      <Icon size={13} /> {Math.abs(pct).toFixed(0)}% vs last month
    </span>
  );
}

function MiniTrend({ title, values, labels, color }: { title: string; values: number[]; labels: string[]; color: string }) {
  const max = Math.max(1, ...values);
  const now = values[values.length - 1] || 0;
  const prev = values[values.length - 2] || 0;
  return (
    <div className={`${card} p-5`}>
      <p className="text-xs font-semibold uppercase tracking-wider text-gray-500">{title}</p>
      <div className="mt-1 flex items-end justify-between gap-2">
        <p className="text-2xl font-bold tabular-nums text-gray-900 dark:text-white">{now}</p>
        <Growth now={now} prev={prev} />
      </div>
      <p className="text-[11px] text-gray-400">this month</p>
      <div className="mt-4 flex h-20 items-end gap-1.5">
        {values.map((v, i) => (
          <div key={i} className="group relative flex h-full flex-1 flex-col justify-end">
            <div className={`w-full rounded-t ${i === values.length - 1 ? color : `${color} opacity-40`} transition-all duration-700`} style={{ height: `${Math.max(v ? 4 : 0, (v / max) * 100)}%` }} />
            <span className="pointer-events-none absolute -top-6 left-1/2 hidden -translate-x-1/2 rounded bg-gray-900 px-1.5 py-0.5 text-[10px] font-semibold text-white group-hover:block">{v}</span>
          </div>
        ))}
      </div>
      <div className="mt-1.5 flex gap-1.5">
        {labels.map((l, i) => (
          <span key={i} className="flex-1 text-center text-[10px] text-gray-400">
            {l}
          </span>
        ))}
      </div>
    </div>
  );
}

function BarList({ rows, total, color }: { rows: [string, number][]; total: number; color: string }) {
  if (!rows.length) return <p className="py-6 text-center text-sm text-gray-400">No data yet</p>;
  return (
    <ul className="space-y-3">
      {rows.map(([k, v]) => (
        <li key={k}>
          <div className="mb-1 flex items-center justify-between text-sm">
            <span className="text-gray-700 dark:text-gray-300">{titleCase(k)}</span>
            <span className="tabular-nums text-gray-500">
              <b className="text-gray-900 dark:text-white">{v}</b> · {total ? Math.round((v / total) * 100) : 0}%
            </span>
          </div>
          <div className="h-2 overflow-hidden rounded-full bg-gray-100 dark:bg-white/[0.06]">
            <div className={`h-full rounded-full ${color} transition-all duration-700`} style={{ width: `${total ? (v / total) * 100 : 0}%` }} />
          </div>
        </li>
      ))}
    </ul>
  );
}

export default function AdminAnalytics() {
  const [data, setData] = useState<Analytics | null>(null);
  const [categories, setCategories] = useState<{ name: string; productCount: number }[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const [a, c] = await Promise.all([
        adminFetch<{ data: Analytics }>("/admin/analytics"),
        adminFetch<{ data: { name: string; productCount: number }[] }>("/admin/categories?limit=100").catch(() => ({ data: [] })),
      ]);
      setData(a.data);
      setCategories(c.data || []);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Unable to load analytics");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const derived = useMemo(() => {
    if (!data) return null;
    const os = data.orderStatuses || {};
    const revenueOrders = REVENUE_STATUSES.reduce((s, k) => s + (os[k] || 0), 0);
    const closed = (os.cancelled || 0) + (os.returned || 0);
    const labels = data.monthlyTrends.map((m) => new Date(`${m.month}-01T00:00:00`).toLocaleDateString("en-GB", { month: "short" }));
    return {
      aov: revenueOrders ? data.grossRevenue / revenueOrders : 0,
      deliveryRate: data.orders ? ((os.delivered || 0) / data.orders) * 100 : 0,
      cancelRate: data.orders ? (closed / data.orders) * 100 : 0,
      funnel: ["pending", "confirmed", "processing", "shipped", "delivered", "cancelled", "returned"].filter((k) => os[k]).map((k) => [k, os[k]] as [string, number]),
      listing: Object.entries(data.productStatuses || {}).sort((a, b) => b[1] - a[1]) as [string, number][],
      roles: Object.entries(data.userRoles || { buyer: data.buyers, seller: data.sellers, admin: data.administrators }).filter(([, v]) => v > 0).sort((a, b) => b[1] - a[1]) as [string, number][],
      cats: [...categories].sort((a, b) => b.productCount - a.productCount).slice(0, 8).map((c) => [c.name, c.productCount] as [string, number]),
      labels,
    };
  }, [data, categories]);

  return (
    <div className="space-y-6 pb-10">
      <PageHeader title="Analytics" description="How the marketplace is growing and where orders end up." actions={<RefreshButton onClick={() => void load()} busy={loading} />} />
      {error && <Notice kind="error" onClose={() => setError("")}>{error}</Notice>}

      {loading && !data ? (
        <div className="grid grid-cols-2 gap-4 xl:grid-cols-4">
          {[0, 1, 2, 3].map((i) => (
            <div key={i} className="h-[132px] animate-pulse rounded-2xl bg-gray-200/70 dark:bg-white/[0.06]" />
          ))}
        </div>
      ) : data && derived ? (
        <>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <KpiCard label="Gross revenue" value={pkr(data.grossRevenue)} Icon={Wallet} tone="bg-indigo-50 text-indigo-600 dark:bg-indigo-500/10 dark:text-indigo-300" foot="Confirmed → delivered orders" />
            <KpiCard label="Avg. order value" value={pkr(derived.aov)} Icon={ShoppingCart} tone="bg-sky-50 text-sky-600 dark:bg-sky-500/10 dark:text-sky-300" foot="Per revenue-counted order" />
            <KpiCard label="Delivery rate" value={`${derived.deliveryRate.toFixed(0)}%`} Icon={Percent} tone="bg-emerald-50 text-emerald-600 dark:bg-emerald-500/10 dark:text-emerald-300" foot={`${data.orderStatuses?.delivered || 0} of ${data.orders} orders delivered`} />
            <KpiCard label="Cancel / return rate" value={`${derived.cancelRate.toFixed(0)}%`} Icon={BarChart3} tone="bg-rose-50 text-rose-600 dark:bg-rose-500/10 dark:text-rose-300" foot="Lower is better" />
          </div>

          <div className="grid gap-4 md:grid-cols-3">
            <MiniTrend title="Orders" values={data.monthlyTrends.map((m) => m.orders)} labels={derived.labels} color="bg-indigo-500" />
            <MiniTrend title="New listings" values={data.monthlyTrends.map((m) => m.products)} labels={derived.labels} color="bg-sky-500" />
            <MiniTrend title="New users" values={data.monthlyTrends.map((m) => m.users)} labels={derived.labels} color="bg-emerald-500" />
          </div>

          <div className="grid gap-6 lg:grid-cols-2">
            <section className={`${card} p-5`}>
              <SectionHead title="Order status" sub={`All ${data.orders} orders`} />
              <BarList rows={derived.funnel} total={data.orders} color="bg-indigo-500" />
            </section>
            <section className={`${card} p-5`}>
              <SectionHead title="Top categories" sub="Listings per category" />
              <BarList rows={derived.cats} total={data.products} color="bg-violet-500" />
            </section>
            <section className={`${card} p-5`}>
              <SectionHead title="Listings by status" sub={`All ${data.products} listings`} />
              <BarList rows={derived.listing} total={data.products} color="bg-sky-500" />
            </section>
            <section className={`${card} p-5`}>
              <SectionHead title="Users by role" sub={`All ${data.users} accounts`} />
              <BarList rows={derived.roles} total={data.users} color="bg-emerald-500" />
              <div className="mt-4 flex items-center gap-2 rounded-xl bg-gray-50 p-3 text-xs text-gray-500 dark:bg-white/[0.03]">
                <Users size={14} /> {data.sellers} sellers for {data.buyers} buyers
              </div>
            </section>
          </div>
        </>
      ) : (
        <EmptyState title="No analytics available" Icon={BarChart3} />
      )}
    </div>
  );
}
