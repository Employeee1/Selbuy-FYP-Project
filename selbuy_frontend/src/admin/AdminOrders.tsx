import { useCallback, useEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import { useSearchParams } from "react-router";
import { AnimatePresence, motion } from "framer-motion";
import { Calendar, ChevronRight, Mail, MapPin, Phone, Receipt, Search, X } from "lucide-react";
import { connectRealtime } from "../lib/realtime";
import {
  adminFetch,
  btnDanger,
  btnPrimary,
  btnSecondary,
  card,
  EmptyState,
  fmtDate,
  inputCls,
  Notice,
  PageHeader,
  Pagination,
  pkr,
  RefreshButton,
  shortId,
  StatusBadge,
  TableSkeleton,
  Tabs,
  Thumb,
  timeAgo,
  titleCase,
} from "./ui";

/* ============================================================
   ADMIN · ORDERS — track every order and move it through
   pending → confirmed → processing → shipped → delivered
   ============================================================ */

type OrderItem = {
  id?: string;
  product_id?: string;
  product_name?: string;
  product_image?: string;
  quantity?: number;
  price?: number;
  seller_order_status?: string;
};

type Order = {
  id: string;
  status: string;
  total_amount?: number;
  customer_name?: string;
  shipping_name?: string;
  customer_email?: string;
  customer_phone?: string;
  phone?: string;
  shipping_address?: string;
  shipping_city?: string;
  payment_method?: string;
  payment_status?: string;
  created_at?: string;
  updated_at?: string;
  items?: OrderItem[];
};

type Tab = "" | "pending" | "confirmed" | "processing" | "shipped" | "delivered" | "cancelled" | "returned";
const TABS: { value: Tab; label: string }[] = [
  { value: "", label: "All" },
  { value: "pending", label: "Pending" },
  { value: "confirmed", label: "Confirmed" },
  { value: "processing", label: "Processing" },
  { value: "shipped", label: "Shipped" },
  { value: "delivered", label: "Delivered" },
  { value: "cancelled", label: "Cancelled" },
  { value: "returned", label: "Returned" },
];

/** allowed next steps (mirrors the backend rules) */
const NEXT: Record<string, { status: string; label: string; danger?: boolean }[]> = {
  pending: [
    { status: "confirmed", label: "Confirm order" },
    { status: "cancelled", label: "Cancel", danger: true },
  ],
  confirmed: [
    { status: "processing", label: "Start processing" },
    { status: "cancelled", label: "Cancel", danger: true },
  ],
  processing: [
    { status: "shipped", label: "Mark as shipped" },
    { status: "cancelled", label: "Cancel", danger: true },
  ],
  shipped: [
    { status: "delivered", label: "Mark as delivered" },
    { status: "returned", label: "Mark returned", danger: true },
  ],
  delivered: [{ status: "returned", label: "Mark returned", danger: true }],
};

const FLOW = ["pending", "confirmed", "processing", "shipped", "delivered"];
const PAGE_SIZE = 20;

const customerOf = (o: Order) => o.customer_name || o.shipping_name || "Customer";
const phoneOf = (o: Order) => o.customer_phone || o.phone || "";

function OrderDrawer({
  order,
  busy,
  onClose,
  onStatus,
}: {
  order: Order;
  busy: boolean;
  onClose: () => void;
  onStatus: (o: Order, status: string) => void;
}) {
  const s = String(order.status || "").toLowerCase();
  const step = FLOW.indexOf(s);
  const closed = ["cancelled", "returned"].includes(s);
  const itemsTotal = (order.items || []).reduce((t, it) => t + Number(it.price || 0) * Number(it.quantity || 0), 0);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [onClose]);

  return (
    <>
      <motion.div className="fixed inset-0 z-[9998] bg-black/40 backdrop-blur-[2px]" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={onClose} />
      <motion.aside
        role="dialog"
        aria-modal="true"
        aria-label={`Order ${shortId(order.id)}`}
        initial={{ x: "100%" }}
        animate={{ x: 0 }}
        exit={{ x: "100%" }}
        transition={{ type: "spring", damping: 32, stiffness: 320 }}
        className="fixed inset-y-0 right-0 z-[9999] flex w-full max-w-md flex-col bg-white shadow-2xl dark:bg-gray-900"
      >
        <header className="flex items-start justify-between border-b border-gray-100 p-5 dark:border-white/[0.06]">
          <div>
            <p className="text-xs font-medium text-gray-400">Order</p>
            <h2 className="text-xl font-bold text-gray-900 dark:text-white">{shortId(order.id)}</h2>
            <p className="mt-1 flex items-center gap-1.5 text-xs text-gray-500">
              <Calendar size={13} /> {fmtDate(order.created_at, true)}
            </p>
          </div>
          <div className="flex items-center gap-2">
            <StatusBadge status={order.status} />
            <button onClick={onClose} className="grid h-8 w-8 place-items-center rounded-lg text-gray-400 hover:bg-gray-100 dark:hover:bg-white/5" aria-label="Close">
              <X size={17} />
            </button>
          </div>
        </header>

        <div className="flex-1 space-y-6 overflow-y-auto p-5">
          {/* progress */}
          {!closed ? (
            <div>
              <div className="flex items-center">
                {FLOW.map((f, i) => (
                  <div key={f} className="flex flex-1 items-center last:flex-none">
                    <span
                      className={`grid h-6 w-6 shrink-0 place-items-center rounded-full text-[10px] font-bold ${
                        i <= step ? "bg-indigo-600 text-white" : "bg-gray-100 text-gray-400 dark:bg-white/[0.06]"
                      }`}
                    >
                      {i + 1}
                    </span>
                    {i < FLOW.length - 1 && <span className={`mx-1 h-0.5 flex-1 rounded ${i < step ? "bg-indigo-600" : "bg-gray-100 dark:bg-white/[0.06]"}`} />}
                  </div>
                ))}
              </div>
              <div className="mt-1.5 flex justify-between text-[10px] font-medium text-gray-400">
                {FLOW.map((f) => (
                  <span key={f}>{titleCase(f)}</span>
                ))}
              </div>
            </div>
          ) : (
            <Notice kind="error">This order was {s}.</Notice>
          )}

          {/* customer */}
          <section>
            <h3 className="mb-2 text-xs font-semibold uppercase tracking-wider text-gray-400">Customer</h3>
            <div className="space-y-1.5 rounded-xl bg-gray-50 p-4 text-sm dark:bg-white/[0.03]">
              <p className="font-semibold text-gray-900 dark:text-white">{customerOf(order)}</p>
              {order.customer_email && (
                <p className="flex items-center gap-2 text-gray-600 dark:text-gray-300">
                  <Mail size={14} className="text-gray-400" /> {order.customer_email}
                </p>
              )}
              {phoneOf(order) && (
                <p className="flex items-center gap-2 text-gray-600 dark:text-gray-300">
                  <Phone size={14} className="text-gray-400" /> {phoneOf(order)}
                </p>
              )}
              {(order.shipping_address || order.shipping_city) && (
                <p className="flex items-start gap-2 text-gray-600 dark:text-gray-300">
                  <MapPin size={14} className="mt-0.5 shrink-0 text-gray-400" />
                  {[order.shipping_address, order.shipping_city].filter(Boolean).join(", ")}
                </p>
              )}
            </div>
          </section>

          {/* items */}
          <section>
            <h3 className="mb-2 text-xs font-semibold uppercase tracking-wider text-gray-400">Items ({order.items?.length || 0})</h3>
            <ul className="divide-y divide-gray-100 rounded-xl border border-gray-100 dark:divide-white/[0.06] dark:border-white/[0.06]">
              {(order.items || []).map((it, i) => (
                <li key={it.id || i} className="flex items-center gap-3 p-3">
                  <Thumb src={it.product_image} alt={it.product_name || "Product"} />
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-medium text-gray-800 dark:text-gray-100">{it.product_name || "Product"}</p>
                    <p className="text-xs text-gray-400">
                      {it.quantity || 1} × {pkr(it.price)}
                      {it.seller_order_status ? ` · seller: ${titleCase(it.seller_order_status)}` : ""}
                    </p>
                  </div>
                  <p className="text-sm font-semibold tabular-nums text-gray-900 dark:text-white">{pkr(Number(it.price || 0) * Number(it.quantity || 1))}</p>
                </li>
              ))}
              {!order.items?.length && <li className="p-3 text-sm text-gray-400">No item details recorded.</li>}
            </ul>
          </section>

          {/* payment */}
          <section>
            <h3 className="mb-2 text-xs font-semibold uppercase tracking-wider text-gray-400">Payment</h3>
            <dl className="space-y-2 rounded-xl bg-gray-50 p-4 text-sm dark:bg-white/[0.03]">
              <div className="flex justify-between">
                <dt className="text-gray-500">Method</dt>
                <dd className="font-medium text-gray-800 dark:text-gray-200">{order.payment_method ? titleCase(order.payment_method) : "—"}</dd>
              </div>
              <div className="flex justify-between">
                <dt className="text-gray-500">Payment status</dt>
                <dd>{order.payment_status ? <StatusBadge status={order.payment_status} /> : "—"}</dd>
              </div>
              {itemsTotal > 0 && itemsTotal !== Number(order.total_amount) && (
                <div className="flex justify-between">
                  <dt className="text-gray-500">Items subtotal</dt>
                  <dd className="tabular-nums text-gray-800 dark:text-gray-200">{pkr(itemsTotal)}</dd>
                </div>
              )}
              <div className="flex justify-between border-t border-gray-200 pt-2 dark:border-white/10">
                <dt className="font-semibold text-gray-900 dark:text-white">Order total</dt>
                <dd className="text-base font-bold tabular-nums text-gray-900 dark:text-white">{pkr(order.total_amount)}</dd>
              </div>
            </dl>
          </section>
        </div>

        {NEXT[s]?.length ? (
          <footer className="flex gap-2 border-t border-gray-100 p-4 dark:border-white/[0.06]">
            {NEXT[s].map((n) => (
              <button
                key={n.status}
                disabled={busy}
                onClick={() => onStatus(order, n.status)}
                className={`${n.danger ? btnDanger : btnPrimary} flex-1 py-2.5 text-sm`}
              >
                {n.label}
              </button>
            ))}
          </footer>
        ) : null}
      </motion.aside>
    </>
  );
}

export default function AdminOrders() {
  const [params, setParams] = useSearchParams();
  const [tab, setTab] = useState<Tab>((params.get("status") as Tab) || "");
  const [rows, setRows] = useState<Order[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [searchInput, setSearchInput] = useState("");
  const [search, setSearch] = useState("");
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");
  const [counts, setCounts] = useState<Record<string, number>>({});
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [openId, setOpenId] = useState<string | null>(params.get("open"));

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
      if (dateFrom) q.set("dateFrom", dateFrom);
      if (dateTo) q.set("dateTo", dateTo);
      const [list, dash] = await Promise.all([
        adminFetch<{ data: Order[]; pagination?: { total: number } }>(`/admin/orders?${q}`),
        adminFetch<{ data: { orderStatuses: Record<string, number>; orders: number } }>("/admin/dashboard").catch(() => null),
      ]);
      setRows(Array.isArray(list.data) ? list.data : []);
      setTotal(list.pagination?.total ?? list.data?.length ?? 0);
      if (dash) setCounts({ ...dash.data.orderStatuses, "": dash.data.orders });
    } catch (e) {
      setError(e instanceof Error ? e.message : "Unable to load orders");
    } finally {
      setLoading(false);
    }
  }, [page, tab, search, dateFrom, dateTo]);

  useEffect(() => {
    void load();
    return connectRealtime((event) => {
      if (["orders", "order_items"].includes(event.type)) void load();
    });
  }, [load]);

  // if the order opened from the dashboard isn't on this page, fetch it by scanning the first page of all orders
  const [openOrder, setOpenOrder] = useState<Order | null>(null);
  useEffect(() => {
    if (!openId) {
      setOpenOrder(null);
      return;
    }
    const found = rows.find((r) => r.id === openId);
    if (found) setOpenOrder(found);
    else if (!loading) {
      adminFetch<{ data: Order[] }>(`/admin/orders?limit=100`)
        .then((r) => setOpenOrder((r.data || []).find((o) => o.id === openId) || null))
        .catch(() => setOpenOrder(null));
    }
  }, [openId, rows, loading]);

  const closeDrawer = useCallback(() => {
    setOpenId(null);
    if (params.get("open")) {
      params.delete("open");
      setParams(params, { replace: true });
    }
  }, [params, setParams]);

  const updateStatus = async (order: Order, status: string) => {
    if (["cancelled", "returned"].includes(status) && !window.confirm(`Mark order ${shortId(order.id)} as ${status}? This can't be undone.`)) return;
    setBusy(true);
    setError("");
    try {
      await adminFetch(`/admin/orders/${encodeURIComponent(order.id)}/status`, { method: "PATCH", body: JSON.stringify({ status }) });
      setNotice(`Order ${shortId(order.id)} marked as ${status}.`);
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Unable to update order");
    } finally {
      setBusy(false);
    }
  };

  const tabs = useMemo(() => TABS.map((t) => ({ ...t, count: counts[t.value] })), [counts]);

  return (
    <div className="space-y-6 pb-10">
      <PageHeader title="Orders" description="Track every order on Selbuy and move it to the next step." actions={<RefreshButton onClick={() => void load()} busy={loading} />} />

      {error && <Notice kind="error" onClose={() => setError("")}>{error}</Notice>}
      {notice && <Notice kind="success" onClose={() => setNotice("")}>{notice}</Notice>}

      <section className={`${card} overflow-hidden`}>
        <Tabs
          tabs={tabs}
          value={tab}
          onChange={(v) => {
            setTab(v);
            setPage(1);
          }}
        />
        <div className="flex flex-wrap items-center gap-3 p-4">
          <label className="relative w-full max-w-sm">
            <Search size={15} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
            <input value={searchInput} onChange={(e) => setSearchInput(e.target.value)} placeholder="Search customer name or email…" className={`${inputCls} pl-9`} />
          </label>
          <div className="flex items-center gap-2 text-xs text-gray-500">
            <input type="date" aria-label="From date" value={dateFrom} onChange={(e) => { setDateFrom(e.target.value); setPage(1); }} className={`${inputCls} w-auto`} />
            <span>to</span>
            <input type="date" aria-label="To date" value={dateTo} onChange={(e) => { setDateTo(e.target.value); setPage(1); }} className={`${inputCls} w-auto`} />
            {(dateFrom || dateTo) && (
              <button className={btnSecondary} onClick={() => { setDateFrom(""); setDateTo(""); }}>
                Clear
              </button>
            )}
          </div>
          <span className="ml-auto hidden text-xs text-gray-400 lg:block">{total.toLocaleString()} order{total === 1 ? "" : "s"}</span>
        </div>

        {loading && !rows.length ? (
          <TableSkeleton />
        ) : rows.length ? (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[860px] text-sm">
              <thead>
                <tr className="border-y border-gray-100 bg-gray-50/60 text-left text-[11px] font-semibold uppercase tracking-wider text-gray-400 dark:border-white/[0.06] dark:bg-white/[0.02]">
                  <th className="px-5 py-3">Order</th>
                  <th className="px-5 py-3">Customer</th>
                  <th className="px-5 py-3">Items</th>
                  <th className="px-5 py-3 text-right">Total</th>
                  <th className="px-5 py-3">Payment</th>
                  <th className="px-5 py-3">Status</th>
                  <th className="px-5 py-3" />
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100 dark:divide-white/[0.05]">
                {rows.map((o) => {
                  const first = o.items?.[0];
                  const more = (o.items?.length || 0) - 1;
                  return (
                    <tr key={o.id} onClick={() => setOpenId(o.id)} className="cursor-pointer transition hover:bg-gray-50/70 dark:hover:bg-white/[0.02]">
                      <td className="px-5 py-3">
                        <p className="font-semibold text-gray-900 dark:text-white">{shortId(o.id)}</p>
                        <p className="text-xs text-gray-400" title={fmtDate(o.created_at, true)}>{timeAgo(o.created_at)}</p>
                      </td>
                      <td className="px-5 py-3">
                        <p className="text-gray-800 dark:text-gray-200">{customerOf(o)}</p>
                        <p className="text-xs text-gray-400">{o.shipping_city || o.customer_email || ""}</p>
                      </td>
                      <td className="px-5 py-3">
                        <div className="flex items-center gap-2.5">
                          <Thumb src={first?.product_image} alt={first?.product_name || "Product"} size="h-9 w-9" />
                          <div className="min-w-0">
                            <p className="max-w-[200px] truncate text-gray-700 dark:text-gray-300">{first?.product_name || "—"}</p>
                            {more > 0 && <p className="text-xs text-gray-400">+{more} more</p>}
                          </div>
                        </div>
                      </td>
                      <td className="whitespace-nowrap px-5 py-3 text-right font-semibold tabular-nums text-gray-900 dark:text-white">{pkr(o.total_amount)}</td>
                      <td className="px-5 py-3">
                        {o.payment_status ? <StatusBadge status={o.payment_status} /> : <span className="text-xs text-gray-400">—</span>}
                        {o.payment_method && <p className="mt-1 text-[11px] text-gray-400">{titleCase(o.payment_method)}</p>}
                      </td>
                      <td className="px-5 py-3">
                        <StatusBadge status={o.status} />
                      </td>
                      <td className="px-5 py-3 text-right text-gray-300">
                        <ChevronRight size={16} />
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        ) : (
          <EmptyState title={search || dateFrom || dateTo ? "No orders match these filters" : "No orders here yet"} Icon={Receipt} />
        )}
        <Pagination page={page} pageSize={PAGE_SIZE} total={total} onPage={setPage} />
      </section>

      {/* portal: the dashboard content sheet uses backdrop-blur, which would trap a fixed drawer inside it */}
      {createPortal(
        <AnimatePresence>{openOrder && <OrderDrawer key={openOrder.id} order={openOrder} busy={busy} onClose={closeDrawer} onStatus={(o, s) => void updateStatus(o, s)} />}</AnimatePresence>,
        document.body
      )}
    </div>
  );
}
