import { useCallback, useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router";
import { CheckCircle2, Clock3, CreditCard, Search, Undo2, XCircle } from "lucide-react";
import { connectRealtime } from "../lib/realtime";
import {
  adminFetch,
  card,
  EmptyState,
  fmtDate,
  inputCls,
  KpiCard,
  Notice,
  PageHeader,
  Pagination,
  pkr,
  RefreshButton,
  shortId,
  StatusBadge,
  TableSkeleton,
  Tabs,
  titleCase,
} from "./ui";

/* ============================================================
   ADMIN · PAYMENTS — every payment recorded against an order
   ============================================================ */

type Payment = {
  id: string;
  order_id?: string;
  buyer_name?: string;
  buyer_email?: string;
  payment_method?: string;
  amount?: number;
  status?: string;
  reference?: string;
  order_status?: string;
  created_at?: string;
};

type Tab = "" | "pending" | "awaiting_manual_confirmation" | "paid" | "failed" | "refunded";
const TABS: { value: Tab; label: string }[] = [
  { value: "", label: "All" },
  { value: "paid", label: "Paid" },
  { value: "pending", label: "Pending" },
  { value: "awaiting_manual_confirmation", label: "Awaiting confirmation" },
  { value: "failed", label: "Failed" },
  { value: "refunded", label: "Refunded" },
];
const PAGE_SIZE = 25;

export default function AdminPayments() {
  const navigate = useNavigate();
  const [tab, setTab] = useState<Tab>("");
  const [rows, setRows] = useState<Payment[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [searchInput, setSearchInput] = useState("");
  const [search, setSearch] = useState("");
  const [summary, setSummary] = useState<Record<string, { count: number; amount: number }>>({});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    const t = setTimeout(() => {
      setSearch(searchInput.trim());
      setPage(1);
    }, 350);
    return () => clearTimeout(t);
  }, [searchInput]);

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const q = new URLSearchParams({ page: String(page), limit: String(PAGE_SIZE) });
      if (tab) q.set("status", tab);
      if (search) q.set("search", search);
      const [list, sample] = await Promise.all([
        adminFetch<{ data: Payment[]; pagination?: { total: number } }>(`/admin/payments?${q}`),
        // summary of the latest 100 payments (largest page the API allows)
        adminFetch<{ data: Payment[] }>(`/admin/payments?limit=100`).catch(() => null),
      ]);
      setRows(Array.isArray(list.data) ? list.data : []);
      setTotal(list.pagination?.total ?? list.data?.length ?? 0);
      if (sample) {
        const s: Record<string, { count: number; amount: number }> = {};
        for (const p of sample.data || []) {
          const k = String(p.status || "pending").toLowerCase();
          s[k] = s[k] || { count: 0, amount: 0 };
          s[k].count += 1;
          s[k].amount += Number(p.amount || 0);
        }
        setSummary(s);
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : "Unable to load payments");
    } finally {
      setLoading(false);
    }
  }, [page, tab, search]);

  useEffect(() => {
    void load();
    return connectRealtime((event) => {
      if (["orders", "payments", "payment_records"].includes(event.type)) void load();
    });
  }, [load]);

  const pendingTotal = useMemo(
    () => (summary.pending?.amount || 0) + (summary.awaiting_manual_confirmation?.amount || 0),
    [summary]
  );
  const pendingCount = (summary.pending?.count || 0) + (summary.awaiting_manual_confirmation?.count || 0);

  return (
    <div className="space-y-6 pb-10">
      <PageHeader title="Payments" description="Payments recorded against orders, across all payment methods." actions={<RefreshButton onClick={() => void load()} busy={loading} />} />

      {error && <Notice kind="error" onClose={() => setError("")}>{error}</Notice>}

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <KpiCard label="Collected" value={pkr(summary.paid?.amount || 0)} Icon={CheckCircle2} tone="bg-emerald-50 text-emerald-600 dark:bg-emerald-500/10 dark:text-emerald-300" foot={`${summary.paid?.count || 0} paid payments`} />
        <KpiCard label="Outstanding" value={pkr(pendingTotal)} Icon={Clock3} tone="bg-amber-50 text-amber-600 dark:bg-amber-500/10 dark:text-amber-300" foot={`${pendingCount} pending or awaiting confirmation`} />
        <KpiCard label="Failed" value={pkr(summary.failed?.amount || 0)} Icon={XCircle} tone="bg-rose-50 text-rose-600 dark:bg-rose-500/10 dark:text-rose-300" foot={`${summary.failed?.count || 0} failed payments`} />
        <KpiCard label="Refunded" value={pkr(summary.refunded?.amount || 0)} Icon={Undo2} tone="bg-gray-100 text-gray-600 dark:bg-white/[0.06] dark:text-gray-300" foot={`${summary.refunded?.count || 0} refunds`} />
      </div>
      <p className="-mt-3 text-xs text-gray-400">Summary covers the latest 100 payments.</p>

      <section className={`${card} overflow-hidden`}>
        <Tabs
          tabs={TABS}
          value={tab}
          onChange={(v) => {
            setTab(v);
            setPage(1);
          }}
        />
        <div className="flex items-center gap-3 p-4">
          <label className="relative w-full max-w-sm">
            <Search size={15} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
            <input value={searchInput} onChange={(e) => setSearchInput(e.target.value)} placeholder="Search method, status or reference…" className={`${inputCls} pl-9`} />
          </label>
          <span className="ml-auto hidden text-xs text-gray-400 sm:block">{total.toLocaleString()} payment{total === 1 ? "" : "s"}</span>
        </div>

        {loading && !rows.length ? (
          <TableSkeleton />
        ) : rows.length ? (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[820px] text-sm">
              <thead>
                <tr className="border-y border-gray-100 bg-gray-50/60 text-left text-[11px] font-semibold uppercase tracking-wider text-gray-400 dark:border-white/[0.06] dark:bg-white/[0.02]">
                  <th className="px-5 py-3">Date</th>
                  <th className="px-5 py-3">Buyer</th>
                  <th className="px-5 py-3">Order</th>
                  <th className="px-5 py-3">Method</th>
                  <th className="px-5 py-3 text-right">Amount</th>
                  <th className="px-5 py-3">Payment</th>
                  <th className="px-5 py-3">Order status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100 dark:divide-white/[0.05]">
                {rows.map((p) => (
                  <tr key={p.id} className="transition hover:bg-gray-50/70 dark:hover:bg-white/[0.02]">
                    <td className="whitespace-nowrap px-5 py-3 text-xs text-gray-500">{fmtDate(p.created_at, true)}</td>
                    <td className="px-5 py-3">
                      <p className="text-gray-800 dark:text-gray-200">{p.buyer_name || "—"}</p>
                      {p.buyer_email && <p className="text-xs text-gray-400">{p.buyer_email}</p>}
                    </td>
                    <td className="px-5 py-3">
                      {p.order_id ? (
                        <button onClick={() => navigate(`/admin/orders?open=${p.order_id}`)} className="font-semibold text-indigo-600 hover:underline dark:text-indigo-400">
                          {shortId(p.order_id)}
                        </button>
                      ) : (
                        "—"
                      )}
                      {p.reference && <p className="text-[11px] text-gray-400">Ref: {p.reference}</p>}
                    </td>
                    <td className="px-5 py-3 text-gray-600 dark:text-gray-300">{p.payment_method ? titleCase(p.payment_method) : "—"}</td>
                    <td className="whitespace-nowrap px-5 py-3 text-right font-semibold tabular-nums text-gray-900 dark:text-white">{pkr(p.amount)}</td>
                    <td className="px-5 py-3">
                      <StatusBadge status={p.status} />
                    </td>
                    <td className="px-5 py-3">{p.order_status ? <StatusBadge status={p.order_status} /> : <span className="text-gray-400">—</span>}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <EmptyState title={search ? "No payments match your search" : "No payments recorded yet"} Icon={CreditCard} />
        )}
        <Pagination page={page} pageSize={PAGE_SIZE} total={total} onPage={setPage} />
      </section>
    </div>
  );
}
