import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link, useNavigate } from "react-router";
import { Check, Clock3, Package, Receipt, ShieldCheck, Store, TrendingUp, Users, Wallet, X } from "lucide-react";
import { connectRealtime } from "../lib/realtime";
import {
  adminFetch,
  card,
  EmptyState,
  KpiCard,
  Notice,
  pkr,
  RefreshButton,
  SectionHead,
  shortId,
  StatusBadge,
  Thumb,
  timeAgo,
  titleCase,
  ViewAll,
  btnPrimary,
  btnDanger,
} from "./ui";

/* ============================================================
   ADMIN DASHBOARD — marketplace overview from real data:
   /admin/dashboard + latest orders + listings awaiting review
   ============================================================ */

type Stats = {
  users: number;
  buyers: number;
  sellers: number;
  administrators: number;
  userStatuses?: Record<string, number>;
  products: number;
  pendingProducts: number;
  productStatuses: Record<string, number>;
  orders: number;
  pendingOrders: number;
  orderStatuses: Record<string, number>;
  grossRevenue: number;
  monthlyTrends: { month: string; users: number; products: number; orders: number }[];
};

type Row = Record<string, any>;

const ORDER_FLOW = ["pending", "confirmed", "processing", "shipped", "delivered", "cancelled", "returned"];

function greeting() {
  const h = new Date().getHours();
  return h < 12 ? "Good morning" : h < 17 ? "Good afternoon" : "Good evening";
}

/* 6-month activity chart (grouped bars: orders / new listings / new users) */
function TrendChart({ data }: { data: Stats["monthlyTrends"] }) {
  const [hover, setHover] = useState<number | null>(null);
  const series = [
    { key: "orders" as const, label: "Orders", color: "bg-indigo-500" },
    { key: "products" as const, label: "New listings", color: "bg-sky-400" },
    { key: "users" as const, label: "New users", color: "bg-emerald-400" },
  ];
  const max = Math.max(1, ...data.flatMap((m) => series.map((s) => m[s.key])));
  const monthLabel = (m: string) => new Date(`${m}-01T00:00:00`).toLocaleDateString("en-GB", { month: "short" });
  return (
    <div>
      <div className="mb-3 flex flex-wrap gap-4 text-xs text-gray-500">
        {series.map((s) => (
          <span key={s.key} className="flex items-center gap-1.5">
            <span className={`h-2.5 w-2.5 rounded-sm ${s.color}`} /> {s.label}
          </span>
        ))}
      </div>
      <div className="relative flex h-[200px] items-end gap-3 border-b border-gray-100 dark:border-white/[0.06]">
        {[0.25, 0.5, 0.75].map((t) => (
          <div key={t} className="pointer-events-none absolute inset-x-0 border-t border-dashed border-gray-100 dark:border-white/[0.05]" style={{ bottom: `${t * 100}%` }} />
        ))}
        {data.map((m, i) => (
          <div
            key={m.month}
            className={`relative flex h-full flex-1 items-end justify-center gap-1 rounded-lg transition ${hover === i ? "bg-gray-50 dark:bg-white/[0.03]" : ""}`}
            onMouseEnter={() => setHover(i)}
            onMouseLeave={() => setHover(null)}
          >
            {series.map((s) => (
              <div
                key={s.key}
                className={`w-full max-w-[18px] rounded-t-md ${s.color} transition-all duration-700`}
                style={{ height: `${Math.max(m[s.key] > 0 ? 3 : 0, (m[s.key] / max) * 100)}%` }}
              />
            ))}
            {hover === i && (
              <div className="absolute bottom-full z-10 mb-2 w-36 rounded-xl border border-gray-200 bg-white p-2.5 text-xs shadow-lg dark:border-white/10 dark:bg-gray-800">
                <p className="mb-1 font-semibold text-gray-900 dark:text-white">
                  {new Date(`${m.month}-01T00:00:00`).toLocaleDateString("en-GB", { month: "long", year: "numeric" })}
                </p>
                {series.map((s) => (
                  <p key={s.key} className="flex justify-between text-gray-500">
                    {s.label} <b className="text-gray-800 dark:text-gray-200">{m[s.key]}</b>
                  </p>
                ))}
              </div>
            )}
          </div>
        ))}
      </div>
      <div className="mt-2 flex gap-3">
        {data.map((m) => (
          <span key={m.month} className="flex-1 text-center text-[11px] font-medium text-gray-400">
            {monthLabel(m.month)}
          </span>
        ))}
      </div>
    </div>
  );
}

function Breakdown({ title, entries, total, colors }: { title: string; entries: [string, number][]; total: number; colors: Record<string, string> }) {
  return (
    <div>
      <p className="mb-2 text-xs font-semibold uppercase tracking-wider text-gray-400">{title}</p>
      <div className="flex h-2 overflow-hidden rounded-full bg-gray-100 dark:bg-white/[0.06]">
        {entries.map(([k, v]) => (
          <div key={k} className={colors[k] || "bg-gray-300"} style={{ width: `${total ? (v / total) * 100 : 0}%` }} title={`${titleCase(k)}: ${v}`} />
        ))}
      </div>
      <div className="mt-2.5 grid grid-cols-2 gap-x-4 gap-y-1.5">
        {entries.map(([k, v]) => (
          <div key={k} className="flex items-center justify-between text-xs">
            <span className="flex items-center gap-1.5 text-gray-600 dark:text-gray-300">
              <span className={`h-2 w-2 rounded-full ${colors[k] || "bg-gray-300"}`} /> {titleCase(k)}
            </span>
            <b className="tabular-nums text-gray-900 dark:text-white">{v}</b>
          </div>
        ))}
      </div>
    </div>
  );
}

export default function AdminDashboard() {
  const navigate = useNavigate();
  const [name, setName] = useState("Admin");
  const [stats, setStats] = useState<Stats | null>(null);
  const [recentOrders, setRecentOrders] = useState<Row[]>([]);
  const [reviewQueue, setReviewQueue] = useState<Row[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busyId, setBusyId] = useState("");
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  const load = useCallback(async (silent = false) => {
    if (silent) setRefreshing(true);
    setError("");
    try {
      const [dash, orders, pending] = await Promise.all([
        adminFetch<{ data: Stats }>("/admin/dashboard"),
        adminFetch<{ data: Row[] }>("/admin/orders?limit=6").catch(() => ({ data: [] as Row[] })),
        adminFetch<{ data: Row[] }>("/admin/products?status=pending&limit=5").catch(() => ({ data: [] as Row[] })),
      ]);
      setStats(dash.data);
      setRecentOrders(Array.isArray(orders.data) ? orders.data : []);
      setReviewQueue(Array.isArray(pending.data) ? pending.data : []);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Unable to load dashboard");
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    let parsed: Row | null = null;
    try {
      parsed = JSON.parse(localStorage.getItem("user") || "null");
    } catch {
      parsed = null;
    }
    if (!parsed) {
      navigate("/signin");
      return;
    }
    const role = String(parsed.role || "").toLowerCase();
    if (role !== "admin" && role !== "staff") {
      navigate(role === "seller" ? "/seller/dashboard" : "/buyer/dashboard");
      return;
    }
    setName(String(parsed.name || "Admin").split(" ")[0]);
    void load();
    const disconnect = connectRealtime((event) => {
      if (!["users", "products", "orders", "bids"].includes(event.type)) return;
      clearTimeout(timer.current);
      timer.current = setTimeout(() => void load(true), 600);
    });
    return () => {
      clearTimeout(timer.current);
      disconnect();
    };
  }, [navigate, load]);

  const moderate = async (id: string, status: "active" | "rejected") => {
    setBusyId(id);
    setError("");
    try {
      await adminFetch(`/admin/products/${encodeURIComponent(id)}/status`, { method: "PATCH", body: JSON.stringify({ status }) });
      setReviewQueue((q) => q.filter((p) => p.id !== id));
      setNotice(status === "active" ? "Listing approved and now live." : "Listing rejected.");
      void load(true);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Unable to update listing");
    } finally {
      setBusyId("");
    }
  };

  const orderEntries = useMemo(() => {
    const s = stats?.orderStatuses || {};
    return ORDER_FLOW.filter((k) => s[k]).map((k) => [k, s[k]] as [string, number]);
  }, [stats]);

  const listingEntries = useMemo(
    () => Object.entries(stats?.productStatuses || {}).sort((a, b) => b[1] - a[1]) as [string, number][],
    [stats]
  );

  if (loading)
    return (
      <div className="space-y-6">
        <div className="h-14 w-1/2 animate-pulse rounded-2xl bg-gray-200/70 dark:bg-white/[0.06]" />
        <div className="grid grid-cols-2 gap-4 xl:grid-cols-4">
          {[0, 1, 2, 3].map((i) => (
            <div key={i} className="h-[132px] animate-pulse rounded-2xl bg-gray-200/70 dark:bg-white/[0.06]" />
          ))}
        </div>
        <div className="h-[320px] animate-pulse rounded-2xl bg-gray-200/70 dark:bg-white/[0.06]" />
      </div>
    );

  const s = stats;
  const pendingOrders = s?.pendingOrders || 0;
  const pendingListings = s?.pendingProducts || 0;

  return (
    <div className="space-y-6 pb-10">
      {/* header */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-[28px] font-bold tracking-tight text-gray-900 dark:text-white">
            {greeting()}, {name}
          </h1>
          <p className="mt-1 text-sm text-gray-500 dark:text-gray-400">
            {new Date().toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long", year: "numeric" })} · Marketplace overview
          </p>
        </div>
        <div className="flex items-center gap-2">
          <RefreshButton onClick={() => void load(true)} busy={refreshing} />
          <Link
            to="/welcome"
            className="inline-flex h-10 items-center gap-2 rounded-xl bg-indigo-600 px-4 text-sm font-semibold text-white shadow-md shadow-indigo-500/25 transition hover:bg-indigo-700"
          >
            <Store size={16} /> Open store
          </Link>
        </div>
      </div>

      {error && <Notice kind="error" onClose={() => setError("")}>{error}</Notice>}
      {notice && <Notice kind="success" onClose={() => setNotice("")}>{notice}</Notice>}

      {/* attention */}
      {(pendingListings > 0 || pendingOrders > 0) && (
        <div className="grid gap-3 md:grid-cols-2">
          {pendingListings > 0 && (
            <Link to="/admin/products/pending" className="group flex items-center justify-between rounded-xl border border-amber-200/80 bg-amber-50/70 px-4 py-3 text-sm font-medium text-amber-800 transition hover:shadow-sm dark:border-amber-500/20 dark:bg-amber-500/10 dark:text-amber-300">
              <span className="flex items-center gap-2.5">
                <ShieldCheck size={17} /> {pendingListings} listing{pendingListings > 1 ? "s" : ""} waiting for approval
              </span>
              <span className="text-xs font-bold">Review →</span>
            </Link>
          )}
          {pendingOrders > 0 && (
            <Link to="/admin/orders?status=pending" className="group flex items-center justify-between rounded-xl border border-sky-200/80 bg-sky-50/70 px-4 py-3 text-sm font-medium text-sky-800 transition hover:shadow-sm dark:border-sky-500/20 dark:bg-sky-500/10 dark:text-sky-300">
              <span className="flex items-center gap-2.5">
                <Clock3 size={17} /> {pendingOrders} order{pendingOrders > 1 ? "s" : ""} still pending
              </span>
              <span className="text-xs font-bold">Open orders →</span>
            </Link>
          )}
        </div>
      )}

      {/* KPIs */}
      {s && (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
          <KpiCard label="Gross revenue" value={pkr(s.grossRevenue)} Icon={Wallet} tone="bg-indigo-50 text-indigo-600 dark:bg-indigo-500/10 dark:text-indigo-300" foot="Confirmed → delivered orders" to="/admin/payments" />
          <KpiCard label="Orders" value={s.orders.toLocaleString()} Icon={Receipt} tone="bg-sky-50 text-sky-600 dark:bg-sky-500/10 dark:text-sky-300" foot={`${pendingOrders} pending`} to="/admin/orders" />
          <KpiCard label="Listings" value={s.products.toLocaleString()} Icon={Package} tone="bg-violet-50 text-violet-600 dark:bg-violet-500/10 dark:text-violet-300" foot={`${s.productStatuses?.active || 0} live · ${pendingListings} in review`} to="/admin/products" />
          <KpiCard label="Users" value={s.users.toLocaleString()} Icon={Users} tone="bg-emerald-50 text-emerald-600 dark:bg-emerald-500/10 dark:text-emerald-300" foot={`${s.buyers} buyers · ${s.sellers} sellers`} to="/admin/users-managements" />
        </div>
      )}

      {/* trends + status */}
      {s && (
        <div className="grid gap-6 xl:grid-cols-3">
          <section className={`${card} p-5 xl:col-span-2`}>
            <SectionHead title="Marketplace activity" sub="Last 6 months" action={<ViewAll to="/admin/analytics" label="Analytics" />} />
            {s.monthlyTrends?.length ? <TrendChart data={s.monthlyTrends} /> : <EmptyState title="No activity yet" Icon={TrendingUp} />}
          </section>
          <section className={`${card} space-y-6 p-5`}>
            <SectionHead title="Status overview" sub="Across the whole marketplace" />
            <Breakdown
              title={`Orders · ${s.orders}`}
              entries={orderEntries}
              total={s.orders}
              colors={{ pending: "bg-amber-400", confirmed: "bg-sky-400", processing: "bg-sky-500", shipped: "bg-violet-500", delivered: "bg-emerald-500", cancelled: "bg-rose-400", returned: "bg-rose-300" }}
            />
            <Breakdown
              title={`Listings · ${s.products}`}
              entries={listingEntries}
              total={s.products}
              colors={{ active: "bg-emerald-500", pending: "bg-amber-400", inactive: "bg-gray-400", rejected: "bg-rose-400", removed: "bg-rose-300", sold: "bg-sky-500" }}
            />
          </section>
        </div>
      )}

      {/* review queue + recent orders */}
      <div className="grid gap-6 xl:grid-cols-5">
        <section className={`${card} p-5 xl:col-span-2`}>
          <SectionHead title="Approval queue" sub="Newest listings waiting for review" action={<ViewAll to="/admin/products/pending" />} />
          {reviewQueue.length ? (
            <ul className="space-y-3">
              {reviewQueue.map((p) => (
                <li key={p.id} className="flex items-center gap-3 rounded-xl border border-gray-100 p-2.5 dark:border-white/[0.06]">
                  <Thumb src={p.images?.[0]} alt={p.title} size="h-12 w-12" />
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-semibold text-gray-800 dark:text-gray-100">{p.title}</p>
                    <p className="truncate text-xs text-gray-400">
                      {pkr(p.price)} · {p.category || "Uncategorised"} · {timeAgo(p.created_at)}
                    </p>
                  </div>
                  <div className="flex shrink-0 gap-1.5">
                    <button className={btnPrimary} disabled={busyId === p.id} onClick={() => void moderate(p.id, "active")} title="Approve">
                      <Check size={14} /> <span className="hidden sm:inline">Approve</span>
                    </button>
                    <button className={btnDanger} disabled={busyId === p.id} onClick={() => void moderate(p.id, "rejected")} title="Reject" aria-label="Reject">
                      <X size={14} />
                    </button>
                  </div>
                </li>
              ))}
            </ul>
          ) : (
            <EmptyState title="All caught up" text="No listings are waiting for review." Icon={ShieldCheck} />
          )}
        </section>

        <section className={`${card} overflow-hidden xl:col-span-3`}>
          <div className="p-5 pb-0">
            <SectionHead title="Latest orders" sub="Most recent orders on the marketplace" action={<ViewAll to="/admin/orders" />} />
          </div>
          {recentOrders.length ? (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[560px] text-sm">
                <thead>
                  <tr className="border-y border-gray-100 text-left text-[11px] font-semibold uppercase tracking-wider text-gray-400 dark:border-white/[0.06]">
                    <th className="px-5 py-2.5">Order</th>
                    <th className="px-5 py-2.5">Customer</th>
                    <th className="px-5 py-2.5 text-right">Total</th>
                    <th className="px-5 py-2.5">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-100 dark:divide-white/[0.05]">
                  {recentOrders.map((o) => (
                    <tr key={o.id} onClick={() => navigate(`/admin/orders?open=${o.id}`)} className="cursor-pointer transition hover:bg-gray-50/80 dark:hover:bg-white/[0.03]">
                      <td className="px-5 py-3">
                        <p className="font-semibold text-gray-900 dark:text-white">{shortId(o.id)}</p>
                        <p className="text-xs text-gray-400">
                          {timeAgo(o.created_at)} · {(o.items?.length || 0)} item{o.items?.length === 1 ? "" : "s"}
                        </p>
                      </td>
                      <td className="px-5 py-3">
                        <p className="text-gray-700 dark:text-gray-300">{o.customer_name || "Customer"}</p>
                        {o.shipping_city && <p className="text-xs text-gray-400">{o.shipping_city}</p>}
                      </td>
                      <td className="whitespace-nowrap px-5 py-3 text-right font-semibold tabular-nums text-gray-900 dark:text-white">{pkr(o.total_amount)}</td>
                      <td className="px-5 py-3">
                        <StatusBadge status={o.status} />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <EmptyState title="No orders yet" Icon={Receipt} />
          )}
        </section>
      </div>
    </div>
  );
}
