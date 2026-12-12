import {
  useCallback,
  useEffect,
  useState,
  useMemo,
} from "react";
import { API_BASE } from "../lib/api";
import { getSellerType } from "../lib/sellerType";
import LoadingState from "../components/common/LoadingState";


/* ============================================================================
   TYPES
   ============================================================================ */

type OrderStatus =
  | "Pending"
  | "Processing"
  | "Shipped"
  | "Delivered"
  | "Cancelled"
  | "Rejected"
  | "Returned";

type PaymentStatus = "Paid" | "Pending" | "Failed" | "Refunded";

interface OrderItem {
  id: string;
  productId: string;
  productName: string;
  productImage: string;
  quantity: number;
  price: number;
}

interface Order {
  id: string;
  orderNumber: string;
  customerId: string;
  customerName: string;
  customerEmail: string;
  customerPhone: string;
  /** Buyer's phone is shared only after this seller confirms (proposal 4.15). */
  contactShared?: boolean;
  items: OrderItem[];
  totalAmount: number;
  status: OrderStatus;
  paymentStatus: PaymentStatus;
  shippingAddress: string;
  shippingCity?: string;
  paymentMethod?: string;
  orderDate: string;
  updatedAt: string;
  notes?: string;
  timeline: { status: string; date: string; note?: string }[];
  rejectionReason?: string;
}

interface Filters {
  search: string;
  status: string;
  paymentStatus: string;
  dateFrom: string;
  dateTo: string;
  minAmount: string;
  maxAmount: string;
}

/* ============================================================================
   CONSTANTS
   ============================================================================ */

const STATUSES: { id: OrderStatus; title: string; dot: string; color: string }[] = [
  { id: "Pending", title: "Pending", dot: "bg-amber-500", color: "border-amber-200 dark:border-amber-500/30 bg-amber-50 dark:bg-amber-500/10" },
  { id: "Processing", title: "Processing", dot: "bg-blue-500", color: "border-blue-200 dark:border-blue-500/30 bg-blue-50 dark:bg-blue-500/10" },
  { id: "Shipped", title: "Shipped", dot: "bg-indigo-500", color: "border-indigo-200 dark:border-indigo-500/30 bg-indigo-50 dark:bg-indigo-500/10" },
  { id: "Delivered", title: "Delivered", dot: "bg-emerald-500", color: "border-emerald-200 dark:border-emerald-500/30 bg-emerald-50 dark:bg-emerald-500/10" },
  { id: "Cancelled", title: "Cancelled", dot: "bg-red-500", color: "border-red-200 dark:border-red-500/30 bg-red-50 dark:bg-red-500/10" },
  { id: "Rejected", title: "Rejected", dot: "bg-rose-500", color: "border-rose-200 dark:border-rose-500/30 bg-rose-50 dark:bg-rose-500/10" },
  { id: "Returned", title: "Returned", dot: "bg-orange-500", color: "border-orange-200 dark:border-orange-500/30 bg-orange-50 dark:bg-orange-500/10" },
];

const VALID_TRANSITIONS: Record<OrderStatus, OrderStatus[]> = {
  Pending: ["Processing"],
  Processing: ["Shipped"],
  Shipped: ["Delivered"],
  Delivered: [],
  Cancelled: [],
  Rejected: [],
  Returned: [],
};

/** Status label colours for the table (light + dark). */
const STATUS_BADGE: Record<OrderStatus, string> = {
  Pending: "bg-amber-50 text-amber-700 dark:bg-amber-500/15 dark:text-amber-300",
  Processing: "bg-blue-50 text-blue-700 dark:bg-blue-500/15 dark:text-blue-300",
  Shipped: "bg-indigo-50 text-indigo-700 dark:bg-indigo-500/15 dark:text-indigo-300",
  Delivered: "bg-emerald-50 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300",
  Cancelled: "bg-red-50 text-red-700 dark:bg-red-500/15 dark:text-red-300",
  Rejected: "bg-rose-50 text-rose-700 dark:bg-rose-500/15 dark:text-rose-300",
  Returned: "bg-orange-50 text-orange-700 dark:bg-orange-500/15 dark:text-orange-300",
};

/** The one-click next step shown in each row (same rules as VALID_TRANSITIONS). */
const NEXT_STEP: Partial<Record<OrderStatus, { status: OrderStatus; label: string }>> = {
  Pending: { status: "Processing", label: "Accept" },
  Processing: { status: "Shipped", label: "Mark shipped" },
  Shipped: { status: "Delivered", label: "Mark delivered" },
};

/**
 * An individual seller hands the item over in person, so there is no "Shipped" step:
 * an accepted order goes straight to Delivered. (Old orders already Shipped can still be delivered.)
 */
const isIndividual = () => getSellerType() === "individual";
function allowedTransitions(status: OrderStatus): OrderStatus[] {
  return isIndividual() && status === "Processing" ? ["Delivered"] : VALID_TRANSITIONS[status];
}
function nextStep(status: OrderStatus) {
  return isIndividual() && status === "Processing"
    ? { status: "Delivered" as OrderStatus, label: "Mark delivered" }
    : NEXT_STEP[status];
}

const PAYMENT_STYLES: Record<PaymentStatus, string> = {
  Paid: "bg-emerald-50 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-400",
  Pending: "bg-amber-50 text-amber-700 dark:bg-amber-500/15 dark:text-amber-400",
  Failed: "bg-red-50 text-red-700 dark:bg-red-500/15 dark:text-red-400",
  Refunded: "bg-purple-50 text-purple-700 dark:bg-purple-500/15 dark:text-purple-400",
};

/* ============================================================================
   UTILITIES
   ============================================================================ */

let idCounter = 200;
function uid(prefix = "ord") {
  idCounter += 1;
  return `${prefix}-${Date.now()}-${idCounter}`;
}

function formatDate(dateStr: string) {
  if (!dateStr) return "—";
  const d = new Date(dateStr);
  if (isNaN(d.getTime())) return dateStr;
  return d.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });
}

function formatCurrency(amount: number) {
  return new Intl.NumberFormat("en-PK", {
    style: "currency",
    currency: "PKR",
    maximumFractionDigits: 0,
  }).format(amount);
}

/* ============================================================================
   TOAST COMPONENT
   ============================================================================ */

function Toasts({ toasts }: { toasts: { id: string; message: string }[] }) {
  return (
    <div className="fixed bottom-5 right-5 z-[99999] flex flex-col gap-2">
      {toasts.map((t) => (
        <div
          key={t.id}
          className="animate-in slide-in-from-right rounded-xl bg-gray-900 px-4 py-3 text-sm text-white shadow-xl dark:bg-white dark:text-gray-900"
        >
          {t.message}
        </div>
      ))}
    </div>
  );
}

/* ============================================================================
   ORDER DETAIL PANEL
   ============================================================================ */

function OrderDetailPanel({
  order,
  onClose,
  onUpdateStatus,
}: {
  order: Order;
  onClose: () => void;
  onUpdateStatus: (status: OrderStatus) => void;
}) {
  const allowed = allowedTransitions(order.status);

  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-black/40 backdrop-blur-sm">
      <div className="flex h-full w-full max-w-lg flex-col bg-white shadow-2xl dark:bg-gray-900">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-gray-100 px-5 py-4 dark:border-gray-800">
          <div>
            <h2 className="text-lg font-bold text-gray-900 dark:text-white">{order.orderNumber}</h2>
            <p className="text-xs text-gray-400 dark:text-gray-500">Placed {formatDate(order.orderDate)}</p>
          </div>
          <button
            onClick={onClose}
            className="rounded-lg p-2 text-gray-400 dark:text-gray-500 hover:bg-gray-100 hover:text-gray-600 dark:hover:text-white dark:hover:bg-gray-800"
          >
            <svg className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
            </svg>
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto px-5 py-4 space-y-5">
          {/* Status + Payment */}
          <div className="flex flex-wrap gap-2">
            <span className={`rounded-full px-3 py-1 text-xs font-semibold ${STATUS_BADGE[order.status] || STATUS_BADGE.Pending}`}>
              {order.status}
            </span>
            <span className={`rounded-full px-3 py-1 text-xs font-semibold ${PAYMENT_STYLES[order.paymentStatus]}`}>
              {order.paymentStatus}
            </span>
            {order.paymentMethod && (
              <span className="rounded-full bg-slate-100 px-3 py-1 text-xs font-semibold text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                {order.paymentMethod === "bank_transfer" ? "Bank transfer" : "Cash on delivery"}
              </span>
            )}
          </div>
          {order.rejectionReason && <p className="rounded-xl border border-rose-200 dark:border-rose-500/30 bg-rose-50 dark:bg-rose-500/10 p-3 text-sm text-rose-800 dark:text-rose-200"><strong>Rejection reason:</strong> {order.rejectionReason}</p>}

          {/* Customer */}
          <section>
            <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-gray-400 dark:text-gray-500">Customer</h3>
            <div className="rounded-xl border border-gray-100 bg-gray-50 p-3 dark:border-gray-700 dark:bg-gray-800">
              <p className="font-medium text-gray-900 dark:text-white">{order.customerName}</p>
              <p className="text-sm text-gray-500 dark:text-gray-400">{order.customerEmail}</p>
              {order.contactShared === false ? (
                <p className="text-xs text-amber-600 dark:text-amber-400">Phone number is shared once you confirm (accept) this order.</p>
              ) : order.customerPhone ? (
                <a href={`tel:${order.customerPhone.replace(/[^\d+]/g, "")}`} className="text-sm text-blue-600 dark:text-blue-400 hover:underline">{order.customerPhone}</a>
              ) : (
                <p className="text-sm text-gray-500 dark:text-gray-400">Phone not provided</p>
              )}
              <p className="mt-1 text-sm text-gray-600 dark:text-gray-300">{order.shippingAddress}</p>
            </div>
          </section>

          {/* Items */}
          <section>
            <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-gray-400 dark:text-gray-500">Items</h3>
            <div className="space-y-2">
              {order.items.map((item) => (
                <div key={item.id} className="flex gap-3 rounded-xl border border-gray-100 p-3 dark:border-gray-700">
                  <img src={item.productImage} alt="" className="h-14 w-14 rounded-lg object-cover" />
                  <div className="flex-1 min-w-0">
                    <p className="truncate font-medium text-gray-900 dark:text-white">{item.productName}</p>
                    <p className="text-sm text-gray-500 dark:text-gray-400">Qty: {item.quantity}</p>
                    <p className="text-sm font-semibold text-indigo-600 dark:text-indigo-400">{formatCurrency(item.price * item.quantity)}</p>
                  </div>
                </div>
              ))}
            </div>
            <div className="mt-3 flex justify-between border-t border-gray-100 pt-3 dark:border-gray-700">
              <span className="font-semibold text-gray-700 dark:text-gray-300">Total</span>
              <span className="text-lg font-bold text-indigo-600 dark:text-indigo-400">{formatCurrency(order.totalAmount)}</span>
            </div>
          </section>

          {/* Timeline */}
          <section>
            <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-gray-400 dark:text-gray-500">Timeline</h3>
            <div className="space-y-3">
              {order.timeline.map((event, idx) => (
                <div key={idx} className="flex gap-3">
                  <div className="flex flex-col items-center">
                    <div className={`h-2.5 w-2.5 rounded-full ${STATUSES.find(s => s.id === event.status)?.dot || "bg-gray-400"}`} />
                    {idx < order.timeline.length - 1 && <div className="w-px flex-1 bg-gray-200 dark:bg-gray-700" />}
                  </div>
                  <div className="pb-3">
                    <p className="text-sm font-medium text-gray-800 dark:text-gray-200">{event.status}</p>
                    <p className="text-xs text-gray-400 dark:text-gray-500">{formatDate(event.date)}</p>
                    {event.note && <p className="text-xs text-gray-500 dark:text-gray-400 mt-0.5">{event.note}</p>}
                  </div>
                </div>
              ))}
            </div>
          </section>

          {/* Actions */}
          {allowed.length > 0 && (
            <section>
              <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-gray-400 dark:text-gray-500">Actions</h3>
              <div className="flex flex-wrap gap-2">
                {allowed.map((s) => (
                  <button
                    key={s}
                    onClick={() => onUpdateStatus(s)}
                    className="rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-indigo-700 transition"
                  >
                    Mark as {s}
                  </button>
                ))}
              </div>
            </section>
          )}
          {order.status === "Pending" && (
            <button type="button" onClick={() => onUpdateStatus("Rejected")} className="rounded-lg border border-rose-200 dark:border-rose-500/30 px-3 py-2 text-xs font-semibold text-rose-700 dark:text-rose-300 hover:bg-rose-50 dark:hover:bg-rose-500/10">Reject order</button>
          )}
        </div>
      </div>
    </div>
  );
}

/* ============================================================================
   MAIN COMPONENT
   ============================================================================ */


export default function Orders() {
  const [orders, setOrders] = useState<Order[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [search, setSearch] = useState("");
  const [filters, setFilters] = useState<Filters>({
    search: "",
    status: "",
    paymentStatus: "",
    dateFrom: "",
    dateTo: "",
    minAmount: "",
    maxAmount: "",
  });
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [openOrderId, setOpenOrderId] = useState<string | null>(null);
  const [toasts, setToasts] = useState<{ id: string; message: string }[]>([]);
  const [updatingId, setUpdatingId] = useState<string | null>(null);

  const pushToast = (message: string) => {
    const id = uid("toast");
    setToasts((prev) => [...prev, { id, message }]);
    setTimeout(() => setToasts((prev) => prev.filter((t) => t.id !== id)), 3000);
  };

  const loadOrders = useCallback(async () => {
    const token = localStorage.getItem("token") || "";
    if (!token) {
      setOrders([]);
      setError("Sign in with a seller account to view orders.");
      setLoading(false);
      return;
    }
    try {
      const response = await fetch(`${API_BASE}/seller/orders`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      const result = await response.json();
      if (!response.ok || !result.success) {
        throw new Error(result.message || "Unable to load seller orders");
      }
      setOrders(Array.isArray(result.data) ? result.data : []);
      setError("");
    } catch (loadError) {
      setOrders([]);
      setError(loadError instanceof Error ? loadError.message : "Unable to load seller orders");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadOrders();
    const refresh = window.setInterval(() => void loadOrders(), 30000);
    return () => window.clearInterval(refresh);
  }, [loadOrders]);

  /* Filtering */
  const filteredOrders = useMemo(() => {
    let list = [...orders];

    if (search.trim()) {
      const q = search.toLowerCase();
      list = list.filter(
        (o) =>
          o.orderNumber.toLowerCase().includes(q) ||
          o.customerName.toLowerCase().includes(q) ||
          o.items.some((i) => i.productName.toLowerCase().includes(q))
      );
    }
    if (filters.status) list = list.filter((o) => o.status === filters.status);
    if (filters.paymentStatus) list = list.filter((o) => o.paymentStatus === filters.paymentStatus);
    if (filters.minAmount) list = list.filter((o) => o.totalAmount >= Number(filters.minAmount));
    if (filters.maxAmount) list = list.filter((o) => o.totalAmount <= Number(filters.maxAmount));
    if (filters.dateFrom) list = list.filter((o) => new Date(o.orderDate) >= new Date(filters.dateFrom));
    if (filters.dateTo) list = list.filter((o) => new Date(o.orderDate) <= new Date(filters.dateTo));

    return list;
  }, [orders, search, filters]);

  async function updateOrderStatus(id: string, status: OrderStatus) {
    const token = localStorage.getItem("token") || "";
    let rejection_reason: string | undefined;
    if (status === "Rejected") {
      rejection_reason = window.prompt("Please enter the reason for rejecting this order:")?.trim();
      if (!rejection_reason) return;
      if (rejection_reason.length < 5 || rejection_reason.length > 1000) {
        pushToast("Rejection reason must be between 5 and 1000 characters");
        return;
      }
    }
    setUpdatingId(id);
    try {
      const response = await fetch(`${API_BASE}/seller/orders/${id}/status`, {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ status: status.toLowerCase(), rejection_reason }),
      });
      const result = await response.json();
      if (!response.ok || !result.success) {
        throw new Error(result.message || "Unable to update order");
      }
      setOrders((previous) => previous.map((order) => order.id === id ? result.data : order));
      pushToast(`Status updated to ${status}`);
      setOpenOrderId(null);
    } catch (updateError) {
      pushToast(updateError instanceof Error ? updateError.message : "Unable to update order");
    } finally {
      setUpdatingId(null);
    }
  }

  const openOrder = orders.find((o) => o.id === openOrderId) || null;

  const activeFilterCount = Object.values(filters).filter(Boolean).length;

  if (loading) {
    return <LoadingState variant="table" rows={6} label="Loading your orders…" />;
  }

  return (
    <div className="w-full max-w-full min-w-0 overflow-hidden">
      {error && <p role="alert" className="mb-4 rounded-lg bg-red-50 dark:bg-red-500/10 p-3 text-sm text-red-700 dark:text-red-300">{error}</p>}

      {/* Header */}
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-gray-900 dark:text-white">{getSellerType() === "individual" ? "Order Requests" : "Orders"}</h1>
          <p className="text-sm text-gray-500 dark:text-gray-400">
            {filteredOrders.length} order{filteredOrders.length !== 1 ? "s" : ""} found
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {/* Search */}
          <div className="relative">
            <svg className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-400 dark:text-gray-500" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
            </svg>
            <input
              type="text"
              placeholder="Search orders..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="h-9 w-56 rounded-xl border border-gray-200 bg-white pl-9 pr-3 text-sm outline-none focus:border-indigo-400 focus:ring-2 focus:ring-indigo-100 dark:focus:ring-indigo-500/30 dark:border-gray-700 dark:bg-gray-800 dark:text-white"
            />
          </div>

          <button
            onClick={() => setFiltersOpen((o) => !o)}
            className={`flex h-9 items-center gap-1.5 rounded-xl border px-3 text-sm font-medium transition ${
              filtersOpen || activeFilterCount > 0
                ? "border-indigo-300 dark:border-indigo-500/30 bg-indigo-50 dark:bg-indigo-500/10 text-indigo-700 dark:text-indigo-300"
                : "border-gray-200 bg-white text-gray-600 hover:bg-gray-50 dark:hover:bg-gray-800 dark:border-gray-700 dark:bg-gray-800 dark:text-gray-300"
            }`}
          >
            <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M3 4a1 1 0 011-1h16a1 1 0 011 1v2.586a1 1 0 01-.293.707l-6.414 6.414a1 1 0 00-.293.707V17l-4 4v-6.586a1 1 0 00-.293-.707L3.293 7.293A1 1 0 013 6.586V4z" />
            </svg>
            Filters
            {activeFilterCount > 0 && (
              <span className="rounded-full bg-indigo-600 px-1.5 py-0.5 text-[10px] text-white">
                {activeFilterCount}
              </span>
            )}
          </button>

        </div>
      </div>

      {/* Filters Panel */}
      {filtersOpen && (
        <div className="mb-5 grid grid-cols-2 gap-3 rounded-2xl border border-gray-200 bg-white p-4 dark:border-gray-700 dark:bg-gray-800 sm:grid-cols-3 lg:grid-cols-6">
          <div>
            <label className="mb-1 block text-xs font-medium text-gray-500 dark:text-gray-400">Status</label>
            <select
              value={filters.status}
              onChange={(e) => setFilters((f) => ({ ...f, status: e.target.value }))}
              className="h-9 w-full rounded-lg border border-gray-200 bg-white px-2 text-sm dark:border-gray-600 dark:bg-gray-900 dark:text-white"
            >
              <option value="">All</option>
              {STATUSES.map((s) => (
                <option key={s.id} value={s.id}>{s.title}</option>
              ))}
            </select>
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-gray-500 dark:text-gray-400">Payment</label>
            <select
              value={filters.paymentStatus}
              onChange={(e) => setFilters((f) => ({ ...f, paymentStatus: e.target.value }))}
              className="h-9 w-full rounded-lg border border-gray-200 bg-white px-2 text-sm dark:border-gray-600 dark:bg-gray-900 dark:text-white"
            >
              <option value="">All</option>
              <option value="Paid">Paid</option>
              <option value="Pending">Pending</option>
              <option value="Failed">Failed</option>
              <option value="Refunded">Refunded</option>
            </select>
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-gray-500 dark:text-gray-400">Min Amount</label>
            <input
              type="number"
              value={filters.minAmount}
              onChange={(e) => setFilters((f) => ({ ...f, minAmount: e.target.value }))}
              placeholder="0"
              className="h-9 w-full rounded-lg border border-gray-200 bg-white px-2 text-sm dark:border-gray-600 dark:bg-gray-900 dark:text-white"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-gray-500 dark:text-gray-400">Max Amount</label>
            <input
              type="number"
              value={filters.maxAmount}
              onChange={(e) => setFilters((f) => ({ ...f, maxAmount: e.target.value }))}
              placeholder="∞"
              className="h-9 w-full rounded-lg border border-gray-200 bg-white px-2 text-sm dark:border-gray-600 dark:bg-gray-900 dark:text-white"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-gray-500 dark:text-gray-400">From Date</label>
            <input
              type="date"
              value={filters.dateFrom}
              onChange={(e) => setFilters((f) => ({ ...f, dateFrom: e.target.value }))}
              className="h-9 w-full rounded-lg border border-gray-200 bg-white px-2 text-sm dark:border-gray-600 dark:bg-gray-900 dark:text-white"
            />
          </div>
          <div className="flex items-end">
            <button
              onClick={() =>
                setFilters({
                  search: "",
                  status: "",
                  paymentStatus: "",
                  dateFrom: "",
                  dateTo: "",
                  minAmount: "",
                  maxAmount: "",
                })
              }
              className="h-9 w-full rounded-lg border border-gray-200 text-sm font-medium text-gray-600 hover:bg-gray-50 dark:hover:bg-gray-800 dark:border-gray-600 dark:text-gray-300"
            >
              Clear All
            </button>
          </div>
        </div>
      )}

      {/* Orders table */}
      {filteredOrders.length === 0 ? (
        <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-gray-200 bg-white py-16 text-center dark:border-gray-700 dark:bg-gray-900">
          <p className="text-sm font-medium text-gray-600 dark:text-gray-300">
            {orders.length ? "No orders match your search or filters" : "No orders yet"}
          </p>
          <p className="mt-1 text-xs text-gray-400 dark:text-gray-500">
            {orders.length ? "Try changing the search or clearing the filters." : "New orders from buyers will appear here."}
          </p>
        </div>
      ) : (
        <div className="overflow-x-auto rounded-2xl border border-gray-200 bg-white shadow-sm dark:border-gray-700 dark:bg-gray-900">
          <table className="w-full min-w-[1040px] text-left">
            <thead className="bg-gray-50 text-xs font-semibold uppercase tracking-wider text-gray-500 dark:bg-gray-800/60 dark:text-gray-400">
              <tr>
                <th className="px-5 py-4">Order</th>
                <th className="px-3 py-4">Product</th>
                <th className="px-3 py-4">Customer</th>
                <th className="px-3 py-4">Date</th>
                <th className="px-3 py-4">Items</th>
                <th className="px-3 py-4">Total</th>
                <th className="px-3 py-4">Payment</th>
                <th className="px-3 py-4">Status</th>
                <th className="px-5 py-4 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100 dark:divide-gray-800">
              {filteredOrders.map((order) => {
                const first = order.items[0];
                const qty = order.items.reduce((sum, item) => sum + (Number(item.quantity) || 0), 0);
                const next = nextStep(order.status);
                const busy = updatingId === order.id;
                return (
                  <tr
                    key={order.id}
                    onClick={() => setOpenOrderId(order.id)}
                    className="cursor-pointer transition hover:bg-indigo-50/40 dark:hover:bg-white/[0.03]"
                  >
                    <td className="px-5 py-4 text-sm font-bold text-gray-900 dark:text-white">{order.orderNumber}</td>
                    <td className="px-3 py-4">
                      <div className="flex items-center gap-3">
                        {first?.productImage ? (
                          <img src={first.productImage} alt="" className="h-12 w-12 shrink-0 rounded-xl border border-gray-200 object-cover dark:border-gray-700" />
                        ) : (
                          <div className="h-12 w-12 shrink-0 rounded-xl bg-gray-100 dark:bg-gray-800" />
                        )}
                        <div className="min-w-0">
                          <p className="line-clamp-1 text-sm font-semibold text-gray-800 dark:text-gray-100">{first?.productName || "Order item"}</p>
                          {order.items.length > 1 && (
                            <p className="text-xs text-gray-500 dark:text-gray-400">+{order.items.length - 1} more item{order.items.length > 2 ? "s" : ""}</p>
                          )}
                        </div>
                      </div>
                    </td>
                    <td className="px-3 py-4 text-sm text-gray-700 dark:text-gray-200">{order.customerName}</td>
                    <td className="whitespace-nowrap px-3 py-4 text-sm text-gray-500 dark:text-gray-400">{formatDate(order.orderDate)}</td>
                    <td className="px-3 py-4 text-sm text-gray-600 dark:text-gray-300">{qty || order.items.length}</td>
                    <td className="whitespace-nowrap px-3 py-4 text-sm font-bold text-gray-900 dark:text-white">{formatCurrency(order.totalAmount)}</td>
                    <td className="px-3 py-4">
                      <div className="flex flex-col gap-1">
                        <span className="text-xs text-gray-600 dark:text-gray-300">
                          {order.paymentMethod === "bank_transfer" ? "Bank transfer" : "Cash on delivery"}
                        </span>
                        <span className={`w-fit rounded-md px-2 py-0.5 text-[11px] font-semibold ${PAYMENT_STYLES[order.paymentStatus] || PAYMENT_STYLES.Pending}`}>
                          {order.paymentStatus}
                        </span>
                      </div>
                    </td>
                    <td className="px-3 py-4">
                      <span className={`inline-flex rounded-lg px-2.5 py-1 text-xs font-semibold ${STATUS_BADGE[order.status] || STATUS_BADGE.Pending}`}>
                        {order.status}
                      </span>
                    </td>
                    <td className="px-5 py-4" onClick={(e) => e.stopPropagation()}>
                      <div className="flex items-center justify-end gap-2">
                        {next && (
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => void updateOrderStatus(order.id, next.status)}
                            className="whitespace-nowrap rounded-xl bg-indigo-600 px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-indigo-700 disabled:opacity-60"
                          >
                            {busy ? "Updating…" : next.label}
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => setOpenOrderId(order.id)}
                          className="rounded-xl border border-gray-200 px-3 py-1.5 text-xs font-semibold text-indigo-600 transition hover:border-indigo-200 dark:hover:border-indigo-500/50 hover:bg-indigo-50 dark:border-gray-700 dark:text-indigo-400 dark:hover:bg-indigo-500/10"
                        >
                          View
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {/* Detail Panel */}
      {openOrder && (
        <OrderDetailPanel
          order={openOrder}
          onClose={() => setOpenOrderId(null)}
          onUpdateStatus={(status) => updateOrderStatus(openOrder.id, status)}
        />
      )}

      <Toasts toasts={toasts} />
    </div>
  );
}
