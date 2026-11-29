import { FormEvent, useCallback, useEffect, useMemo, useState } from "react";
import { API_BASE } from "../lib/api";
import { connectRealtime } from "../lib/realtime";
import { motion, AnimatePresence } from "framer-motion";
import {
  RefreshCw,
  Search,
  Filter,
  Calendar,
  ChevronLeft,
  ChevronRight,
  X,
  Edit3,
  AlertCircle,
  Trash2,
  Plus,
  Settings,
  Bell,
  BarChart3,
  Package,
  ShoppingCart,
  Gavel,
  CreditCard,
  Sparkles,
  TrendingUp,
  LayoutGrid,
  List,
  Clock,
  CheckCircle2,
  XCircle,
  Inbox,
  Download,
} from "lucide-react";
import { useLocation } from "react-router";

type Row = Record<string, unknown> & { id?: string; key?: string; name?: string };

const WORKFLOWS: Record<string, string[]> = {
  products: ["pending", "active", "rejected", "removed", "inactive"],
  orders: ["pending", "confirmed", "processing", "shipped", "delivered", "cancelled", "returned"],
  bids: ["New Bids", "Reviewing", "Rejected"],
  payments: ["pending", "awaiting_manual_confirmation", "paid", "failed", "refunded", "cancelled"],
};
const ACTIVITY_TYPES = ["view", "click", "search", "add_to_cart", "remove_from_cart", "purchase", "wishlist", "wishlist_remove", "compare", "compare_remove", "bid", "review"];

const TITLES: Record<string, string> = {
  "/admin/products": "Product Listings",
  "/admin/products/pending": "Listings Awaiting Review",
  "/admin/categories": "Product Categories",
  "/admin/orders": "Order Management",
  "/admin/orders/pending": "Orders Awaiting Action",
  "/admin/bidding": "Bid Management",
  "/admin/payments": "Payment Records",
  "/admin/analytics": "Marketplace Analytics",
  "/admin/reports": "Activity Reports",
  "/admin/notifications": "Admin Notifications",
  "/admin/settings": "Platform Settings",
};

const PAGE_ICONS: Record<string, any> = {
  "/admin/products": Package,
  "/admin/products/pending": Package,
  "/admin/categories": LayoutGrid,
  "/admin/orders": ShoppingCart,
  "/admin/orders/pending": ShoppingCart,
  "/admin/bidding": Gavel,
  "/admin/payments": CreditCard,
  "/admin/analytics": BarChart3,
  "/admin/reports": TrendingUp,
  "/admin/notifications": Bell,
  "/admin/settings": Settings,
};

function tokenHeaders(json = false): HeadersInit {
  const token = localStorage.getItem("token") || "";
  return {
    ...(json ? { "Content-Type": "application/json" } : {}),
    Authorization: `Bearer ${token}`,
  };
}

function displayValue(value: unknown) {
  if (value == null || value === "") return "—";
  if (typeof value === "object") return JSON.stringify(value);
  return String(value);
}

function countEntries(value: unknown): [string, number][] {
  if (!value || typeof value !== "object" || Array.isArray(value)) return [];
  return Object.entries(value as Record<string, unknown>).filter(
    (entry): entry is [string, number] => typeof entry[1] === "number"
  );
}

function statusColor(status: string) {
  const s = status.toLowerCase();
  if (["active", "approved", "delivered", "completed", "paid", "accepted", "won"].includes(s))
    return { bg: "bg-emerald-50 dark:bg-emerald-500/10", text: "text-emerald-700 dark:text-emerald-300", dot: "bg-emerald-500", border: "border-emerald-200 dark:border-emerald-500/30", icon: CheckCircle2 };
  if (["pending", "confirmed", "processing", "shipped", "reviewing", "awaiting_manual_confirmation"].includes(s))
    return { bg: "bg-amber-50 dark:bg-amber-500/10", text: "text-amber-700 dark:text-amber-300", dot: "bg-amber-500", border: "border-amber-200 dark:border-amber-500/30", icon: Clock };
  if (["rejected", "cancelled", "canceled", "returned", "lost", "failed", "removed"].includes(s))
    return { bg: "bg-rose-50 dark:bg-rose-500/10", text: "text-rose-700 dark:text-rose-300", dot: "bg-rose-500", border: "border-rose-200 dark:border-rose-500/30", icon: XCircle };
  return { bg: "bg-slate-50 dark:bg-gray-800", text: "text-slate-600 dark:text-gray-300", dot: "bg-slate-400", border: "border-slate-200 dark:border-gray-700", icon: AlertCircle };
}

/* ============================================================
   MAIN
   ============================================================ */
export default function AdminWorkspace() {
  const { pathname } = useLocation();
  const [rows, setRows] = useState<Row[]>([]);
  const [analytics, setAnalytics] = useState<Record<string, unknown> | null>(null);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState("");
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("");
  const [pagination, setPagination] = useState({ page: 1, pageSize: 50, total: 0 });
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [viewMode, setViewMode] = useState<"board" | "list">("board");
  const [notificationTitle, setNotificationTitle] = useState("");
  const [notificationMessage, setNotificationMessage] = useState("");
  const [settingKey, setSettingKey] = useState("");
  const [settingValue, setSettingValue] = useState("");
  const [siteTheme, setSiteTheme] = useState<"light" | "dark">("light");
  const [editingProduct, setEditingProduct] = useState<Row | null>(null);
  const [productForm, setProductForm] = useState({ title: "", category: "", price: "", description: "" });
  const isReportPage = pathname === "/admin/reports";

  const endpoint = useMemo(() => {
    if (pathname === "/admin/products/pending") return "/admin/products?status=pending";
    if (pathname === "/admin/products") return "/admin/products";
    if (pathname === "/admin/categories") return "/admin/categories";
    if (pathname === "/admin/orders/pending") return "/admin/orders/pending";
    if (pathname === "/admin/orders") return "/admin/orders";
    if (pathname === "/admin/bidding") return "/admin/bids";
    if (pathname === "/admin/payments") return "/admin/payments";
    if (pathname === "/admin/analytics") return "/admin/analytics";
    if (pathname === "/admin/reports") return "/admin/reports";
    if (pathname === "/admin/notifications") return "/admin/notifications";
    if (pathname === "/admin/settings") return "/admin/settings";
    return "";
  }, [pathname]);

  const load = useCallback(async () => {
    if (!endpoint) return;
    setLoading(true);
    setError("");
    try {
      const url = new URL(`${API_BASE}${endpoint}`);
      url.searchParams.set("page", String(pagination.page));
      url.searchParams.set("limit", String(pagination.pageSize));
      if (search.trim()) url.searchParams.set("search", search.trim());
      if (statusFilter && pathname !== "/admin/products/pending" && pathname !== "/admin/orders/pending") {
        url.searchParams.set(isReportPage ? "activityType" : "status", statusFilter);
      }
      if (dateFrom) url.searchParams.set("dateFrom", dateFrom);
      if (dateTo) url.searchParams.set("dateTo", dateTo);
      const response = await fetch(url, { headers: tokenHeaders() });
      const result = await response.json();
      if (!response.ok || !result.success) throw new Error(result.message || "Unable to load this page");
      if (pathname === "/admin/analytics") {
        setAnalytics(result.data || {});
        setRows([]);
      } else {
        setAnalytics(null);
        setRows(Array.isArray(result.data) ? result.data : []);
        if (pathname === "/admin/settings") {
          const setting = (Array.isArray(result.data) ? result.data : []).find((row: Row) => row.key === "site_theme");
          const value = typeof setting?.value === "string" ? setting.value : (setting?.value as any)?.theme;
          if (value === "light" || value === "dark") setSiteTheme(value);
        }
        setPagination(result.pagination || { page: pagination.page, pageSize: pagination.pageSize, total: Array.isArray(result.data) ? result.data.length : 0 });
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to load this page");
    } finally {
      setLoading(false);
    }
  }, [dateFrom, dateTo, endpoint, isReportPage, pathname, pagination.page, pagination.pageSize, search, statusFilter]);

  useEffect(() => {
    void load();
    return connectRealtime((event) => {
      if (["products", "orders", "bids", "admin_notifications"].includes(event.type) || (pathname === "/admin/reports" && event.type === "user_activities")) {
        void load();
      }
    });
  }, [load, pathname]);

  const updateStatus = async (kind: "products" | "orders" | "bids", id: string, status: string) => {
    setBusyId(id);
    setError("");
    setMessage("");
    try {
      const response = await fetch(`${API_BASE}/admin/${kind}/${encodeURIComponent(id)}/status`, {
        method: "PATCH",
        headers: tokenHeaders(true),
        body: JSON.stringify({ status }),
      });
      const result = await response.json();
      if (!response.ok || !result.success) throw new Error(result.message || "Unable to update record");
      setMessage("Update saved.");
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to update record");
    } finally {
      setBusyId("");
    }
  };

  const saveProduct = async (event: FormEvent) => {
    event.preventDefault();
    if (!editingProduct?.id) return;
    setBusyId(editingProduct.id);
    setError("");
    setMessage("");
    try {
      const response = await fetch(`${API_BASE}/admin/products/${encodeURIComponent(editingProduct.id)}`, {
        method: "PATCH",
        headers: tokenHeaders(true),
        body: JSON.stringify({ ...productForm, price: Number(productForm.price) }),
      });
      const result = await response.json();
      if (!response.ok || !result.success) throw new Error(result.message || "Unable to save listing");
      setEditingProduct(null);
      setMessage("Listing saved.");
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to save listing");
    } finally {
      setBusyId("");
    }
  };

  const removeListing = async (id: string) => {
    if (!window.confirm("Remove this listing from the marketplace?")) return;
    setBusyId(id);
    try {
      const response = await fetch(`${API_BASE}/admin/products/${encodeURIComponent(id)}`, {
        method: "DELETE",
        headers: tokenHeaders(),
      });
      const result = await response.json();
      if (!response.ok || !result.success) throw new Error(result.message || "Unable to remove listing");
      setMessage("Listing removed.");
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to remove listing");
    } finally {
      setBusyId("");
    }
  };

  const sendNotification = async (event: FormEvent) => {
    event.preventDefault();
    setError("");
    setMessage("");
    try {
      const response = await fetch(`${API_BASE}/admin/notifications`, {
        method: "POST",
        headers: tokenHeaders(true),
        body: JSON.stringify({ title: notificationTitle, message: notificationMessage }),
      });
      const result = await response.json();
      if (!response.ok || !result.success) throw new Error(result.message || "Unable to create notification");
      setNotificationTitle("");
      setNotificationMessage("");
      setMessage("Notification published.");
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to create notification");
    }
  };

  const saveSetting = async (event: FormEvent) => {
    event.preventDefault();
    setError("");
    setMessage("");
    let value: unknown = settingValue;
    try { value = JSON.parse(settingValue); } catch { /* keep string */ }
    try {
      const response = await fetch(`${API_BASE}/admin/settings/${encodeURIComponent(settingKey)}`, {
        method: "PUT",
        headers: tokenHeaders(true),
        body: JSON.stringify({ value }),
      });
      const result = await response.json();
      if (!response.ok || !result.success) throw new Error(result.message || "Unable to save setting");
      setSettingKey("");
      setSettingValue("");
      setMessage("Setting saved.");
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to save setting");
    }
  };

  const saveSiteTheme = async (event: FormEvent) => {
    event.preventDefault();
    setError("");
    setMessage("");
    try {
      const response = await fetch(`${API_BASE}/admin/settings/site_theme`, {
        method: "PUT",
        headers: tokenHeaders(true),
        body: JSON.stringify({ value: siteTheme }),
      });
      const result = await response.json();
      if (!response.ok || !result.success) throw new Error(result.message || "Unable to save default theme");
      window.dispatchEvent(new CustomEvent("selbuy:site-theme-change", { detail: siteTheme }));
      setMessage(`Site default theme set to ${siteTheme}.`);
      await load();
    } catch (error) {
      setError(error instanceof Error ? error.message : "Unable to save default theme");
    }
  };

  const deleteAdminRecord = async (kind: "notifications" | "settings", id: string) => {
    if (!window.confirm(`Delete this ${kind === "notifications" ? "notification" : "setting"}?`)) return;
    setBusyId(id);
    setError("");
    setMessage("");
    try {
      const response = await fetch(`${API_BASE}/admin/${kind}/${encodeURIComponent(id)}`, {
        method: "DELETE",
        headers: tokenHeaders(),
      });
      const result = await response.json();
      if (!response.ok || !result.success) throw new Error(result.message || "Unable to delete record");
      setMessage(`${kind === "notifications" ? "Notification" : "Setting"} deleted.`);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to delete record");
    } finally {
      setBusyId("");
    }
  };

  const filteredRows = useMemo(() => {
    if (!search.trim()) return rows;
    const query = search.toLowerCase();
    return rows.filter((row) => JSON.stringify(row).toLowerCase().includes(query));
  }, [rows, search]);

  useEffect(() => {
    setPagination((current) => current.page === 1 ? current : { ...current, page: 1 });
    setStatusFilter("");
  }, [pathname]);

  const title = TITLES[pathname] || "Admin";
  const PageIcon = PAGE_ICONS[pathname] || Sparkles;
  const kind: "products" | "orders" | "bids" | undefined = pathname.startsWith("/admin/products")
    ? "products"
    : pathname.startsWith("/admin/orders")
      ? "orders"
      : pathname === "/admin/bidding"
        ? "bids"
        : undefined;
  const isPaymentsPage = pathname === "/admin/payments";
  const keys = filteredRows.length ? Object.keys(filteredRows[0]).filter((key) => !["items", "product", "bid_history", "products", "permissions", "metadata"].includes(key)) : [];
  const workflowStatuses = kind ? WORKFLOWS[kind] || [] : isPaymentsPage ? WORKFLOWS.payments : [];
  const boardStatuses = [...new Set([...workflowStatuses, ...filteredRows.map((row) => String(row.status || "")).filter(Boolean)])];

  const totalPages = Math.max(1, Math.ceil(pagination.total / pagination.pageSize));

  const exportReport = () => {
    if (!filteredRows.length) return;
    const columns = [...new Set(filteredRows.flatMap((row) => Object.keys(row)))];
    const cell = (value: unknown) => {
      let text = value && typeof value === "object" ? JSON.stringify(value) : String(value ?? "");
      if (/^[=+@\-\t\r]/.test(text)) text = `'${text}`;
      return `"${text.replace(/"/g, '""')}"`;
    };
    const csv = [columns, ...filteredRows.map((row) => columns.map((column) => row[column] ?? ""))]
      .map((row) => row.map(cell).join(","))
      .join("\r\n");
    const url = URL.createObjectURL(new Blob(["\uFEFF", csv], { type: "text/csv;charset=utf-8" }));
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = `selbuy-activity-report-page-${pagination.page}.csv`;
    anchor.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="admin-workspace min-h-screen bg-white dark:bg-gray-950 text-slate-900 dark:text-white">
      <style>{`
        .dark .admin-workspace { background: #080f1c !important; color: #e2e8f0 !important; }
        .dark .admin-workspace .bg-white dark:bg-gray-900, .dark .admin-workspace .bg-white dark:bg-gray-900\\/70 { background-color: #111b2b !important; }
        .dark .admin-workspace .bg-slate-50 dark:bg-gray-800, .dark .admin-workspace .bg-slate-50 dark:bg-gray-800\\/40 { background-color: #172235 !important; }
        .dark .admin-workspace .border-slate-100 dark:border-gray-800, .dark .admin-workspace .border-slate-200 dark:border-gray-700 { border-color: #26364d !important; }
        .dark .admin-workspace .divide-slate-100 dark:divide-gray-800 > :not([hidden]) ~ :not([hidden]) { border-color: #26364d !important; }
        .dark .admin-workspace .text-slate-900 dark:text-white, .dark .admin-workspace .text-slate-800 dark:text-gray-100, .dark .admin-workspace .text-slate-700 dark:text-gray-200 { color: #e2e8f0 !important; }
        .dark .admin-workspace .text-slate-600 dark:text-gray-300, .dark .admin-workspace .text-slate-500 dark:text-gray-400 { color: #a8b6ca !important; }
        .dark .admin-workspace h1 { background-image: none !important; -webkit-text-fill-color: #f1f5f9; color: #f1f5f9 !important; }
        .dark .admin-workspace input, .dark .admin-workspace select, .dark .admin-workspace textarea { color: #e2e8f0; border-color: #334155; background-color: #111b2b; }
        .dark .admin-workspace input::placeholder { color: #94a3b8; }
      `}</style>
      {/* Ambient background */}
      <div className="pointer-events-none fixed inset-0 overflow-hidden">
        <div className="absolute hidden dark:block -left-40 -top-40 h-[500px] w-[500px] rounded-full bg-indigo-200/15 blur-[140px]" />
        <div className="absolute hidden dark:block -right-40 top-1/3 h-[500px] w-[500px] rounded-full bg-blue-200/10 blur-[140px]" />
      </div>

      <main className="relative mx-auto w-full max-w-7xl space-y-5 px-4 py-8 sm:px-6 lg:px-8">
        {/* Header */}
        <motion.header
          initial={{ opacity: 0, y: -10 }}
          animate={{ opacity: 1, y: 0 }}
          className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between"
        >
          <div>
            <div className="mb-2 flex items-center gap-2">
              <span className="inline-flex items-center gap-1.5 rounded-full border border-indigo-200 dark:border-indigo-500/30 bg-indigo-50 dark:bg-indigo-500/10 px-3 py-1 text-[10px] font-semibold uppercase tracking-widest text-indigo-600 dark:text-indigo-400">
                <Sparkles size={11} /> Admin Workspace
              </span>
            </div>
            <div className="flex items-center gap-3">
              <span className="flex h-11 w-11 items-center justify-center rounded-2xl bg-gradient-to-br from-indigo-500 to-blue-600 text-white shadow-lg shadow-indigo-200 dark:shadow-none">
                <PageIcon size={20} />
              </span>
              <div>
                <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-white sm:text-3xl">
                  {title}
                </h1>
                <p className="text-xs text-slate-500 dark:text-gray-400">
                  {isReportPage ? `${pagination.total.toLocaleString()} matching activities` : `${filteredRows.length} records`}{search && ` matching "${search}"`}
                </p>
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {isReportPage && (
              <button type="button" onClick={exportReport} disabled={!filteredRows.length} className="inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-sm font-medium text-slate-700 shadow-sm transition hover:bg-slate-50 dark:hover:bg-gray-800 disabled:cursor-not-allowed disabled:opacity-50 dark:border-gray-700 dark:bg-gray-900 dark:text-gray-200">
                <Download size={14} /> Export page CSV
              </button>
            )}
        {(kind || isPaymentsPage || isReportPage) && (
              <div className="flex rounded-lg border border-slate-200 dark:border-gray-700 bg-white dark:bg-gray-900 p-0.5 shadow-sm">
                <button
                  onClick={() => setViewMode("board")}
                  className={`flex h-8 w-8 items-center justify-center rounded-md transition ${
                    viewMode === "board" ? "bg-indigo-600 text-white shadow-sm" : "text-slate-400 dark:text-gray-500 hover:text-slate-600 dark:hover:text-white"
                  }`}
                  title="Board view"
                >
                  <LayoutGrid size={14} />
                </button>
                <button
                  onClick={() => setViewMode("list")}
                  className={`flex h-8 w-8 items-center justify-center rounded-md transition ${
                    viewMode === "list" ? "bg-indigo-600 text-white shadow-sm" : "text-slate-400 dark:text-gray-500 hover:text-slate-600 dark:hover:text-white"
                  }`}
                  title="List view"
                >
                  <List size={14} />
                </button>
              </div>
            )}
            <button
              type="button"
              onClick={() => void load()}
              disabled={loading}
              className="inline-flex items-center gap-2 rounded-xl border border-slate-200 dark:border-gray-700 bg-white dark:bg-gray-900 px-3.5 py-2 text-sm font-medium text-slate-700 dark:text-gray-200 shadow-sm transition hover:bg-slate-50 dark:hover:bg-gray-800 disabled:opacity-50"
            >
              <RefreshCw size={14} className={loading ? "animate-spin" : ""} />
              Refresh
            </button>
          </div>
        </motion.header>

        {/* Alerts */}
        <AnimatePresence>
          {error && (
            <motion.p
              initial={{ opacity: 0, y: -10 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -10 }}
              role="alert"
              className="flex items-center gap-2 rounded-2xl border border-red-200 dark:border-red-500/30 bg-red-50/80 dark:bg-red-500/10 px-4 py-3 text-sm text-red-700 dark:text-red-300 shadow-sm backdrop-blur-xl"
            >
              <AlertCircle size={16} className="shrink-0" />
              {error}
            </motion.p>
          )}
          {message && (
            <motion.p
              initial={{ opacity: 0, y: -10 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -10 }}
              role="status"
              className="flex items-center gap-2 rounded-2xl border border-emerald-200 dark:border-emerald-500/30 bg-emerald-50/80 dark:bg-emerald-500/10 px-4 py-3 text-sm text-emerald-700 dark:text-emerald-300 shadow-sm backdrop-blur-xl"
            >
              <CheckCircle2 size={16} className="shrink-0" />
              {message}
            </motion.p>
          )}
        </AnimatePresence>

        {/* Analytics */}
        {pathname === "/admin/analytics" && analytics && (
          <motion.div
            initial={{ opacity: 0, y: 16 }}
            animate={{ opacity: 1, y: 0 }}
            className="space-y-4"
          >
            <section className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
              {Object.entries(analytics).filter(([, value]) => typeof value === "number").map(([key, value], idx) => (
                <motion.article
                  key={key}
                  initial={{ opacity: 0, y: 16 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ delay: idx * 0.05 }}
                  whileHover={{ y: -3 }}
                  className="rounded-2xl border border-slate-200 dark:border-gray-700 bg-white dark:bg-gray-900 p-5 shadow-sm"
                >
                  <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-gray-400">
                    {key.replace(/[A-Z]/g, (l) => ` ${l.toLowerCase()}`)}
                  </p>
                  <p className="mt-2 text-2xl font-bold text-slate-900 dark:text-white">
                    {key === "grossRevenue" ? `Rs. ${Number(value).toLocaleString("en-PK")}` : displayValue(value)}
                  </p>
                </motion.article>
              ))}
            </section>
            <section className="grid gap-4 lg:grid-cols-2">
              {([
                ["Users by role", analytics.userRoles],
                ["Users by account status", analytics.userStatuses],
                ["Products by status", analytics.productStatuses],
                ["Orders by status", analytics.orderStatuses],
                ["Bids by status", analytics.bidStatuses],
              ] as [string, unknown][]).map(([heading, values], idx) => {
                const counts = countEntries(values);
                const max = Math.max(1, ...counts.map(([, value]) => value));
                return (
                  <motion.article
                    key={heading}
                    initial={{ opacity: 0, y: 16 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ delay: 0.2 + idx * 0.06 }}
                    className="rounded-2xl border border-slate-200 dark:border-gray-700 bg-white dark:bg-gray-900 p-5 shadow-sm"
                  >
                    <h2 className="text-sm font-semibold text-slate-900 dark:text-white">{heading}</h2>
                    {counts.length ? (
                      <div className="mt-4 space-y-3">
                        {counts.map(([label, value], i) => (
                          <div key={label}>
                            <div className="mb-1 flex justify-between gap-3 text-xs">
                              <span className="capitalize text-slate-500 dark:text-gray-400">{label}</span>
                              <span className="font-semibold text-slate-900 dark:text-white">{value}</span>
                            </div>
                            <div className="h-1.5 overflow-hidden rounded-full bg-slate-100 dark:bg-gray-800">
                              <motion.div
                                initial={{ width: 0 }}
                                animate={{ width: `${Math.max(1, (value / max) * 100)}%` }}
                                transition={{ delay: 0.3 + i * 0.03, duration: 0.6 }}
                                className="h-full rounded-full bg-gradient-to-r from-indigo-500 to-blue-500"
                              />
                            </div>
                          </div>
                        ))}
                      </div>
                    ) : (
                      <p className="mt-3 text-xs text-slate-400 dark:text-gray-500">No records yet.</p>
                    )}
                  </motion.article>
                );
              })}
            </section>
          </motion.div>
        )}

        {/* Notifications form */}
        {pathname === "/admin/notifications" && (
          <motion.form
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            onSubmit={sendNotification}
            className="grid gap-3 rounded-2xl border border-slate-200 dark:border-gray-700 bg-white dark:bg-gray-900 p-4 shadow-sm sm:grid-cols-[1fr_2fr_auto]"
          >
            <input
              aria-label="Notification title"
              maxLength={160}
              required
              value={notificationTitle}
              onChange={(e) => setNotificationTitle(e.target.value)}
              placeholder="Notification title"
              className="h-10 rounded-xl border border-slate-200 dark:border-gray-700 bg-slate-50 dark:bg-gray-800 px-3 text-sm outline-none transition focus:border-indigo-300 dark:focus:border-indigo-500/50 focus:bg-white dark:focus:bg-gray-800 focus:ring-2 focus:ring-indigo-100 dark:focus:ring-indigo-500/30"
            />
            <input
              aria-label="Notification message"
              maxLength={2000}
              required
              value={notificationMessage}
              onChange={(e) => setNotificationMessage(e.target.value)}
              placeholder="Message for admins"
              className="h-10 rounded-xl border border-slate-200 dark:border-gray-700 bg-slate-50 dark:bg-gray-800 px-3 text-sm outline-none transition focus:border-indigo-300 dark:focus:border-indigo-500/50 focus:bg-white dark:focus:bg-gray-800 focus:ring-2 focus:ring-indigo-100 dark:focus:ring-indigo-500/30"
            />
            <button className="inline-flex h-10 items-center gap-2 rounded-xl bg-gradient-to-r from-indigo-600 to-blue-600 px-5 text-sm font-semibold text-white shadow-md shadow-indigo-200 dark:shadow-none transition hover:shadow-indigo-300">
              <Plus size={14} /> Publish
            </button>
          </motion.form>
        )}

        {/* Settings forms */}
        {pathname === "/admin/settings" && (
          <div className="space-y-3">
            <motion.form
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              onSubmit={saveSiteTheme}
              className="flex flex-wrap items-end gap-3 rounded-2xl border border-slate-200 dark:border-gray-700 bg-white dark:bg-gray-900 p-4 shadow-sm"
            >
              <label className="min-w-56 text-xs font-semibold text-slate-600 dark:text-gray-300">
                Default site theme
                <select
                  value={siteTheme}
                  onChange={(e) => setSiteTheme(e.target.value as "light" | "dark")}
                  className="mt-1 block h-10 w-full rounded-xl border border-slate-200 dark:border-gray-700 bg-slate-50 dark:bg-gray-800 px-3 text-sm outline-none focus:border-indigo-300 dark:focus:border-indigo-500/50 focus:bg-white dark:focus:bg-gray-800"
                >
                  <option value="light">Light</option>
                  <option value="dark">Dark</option>
                </select>
              </label>
              <button className="inline-flex h-10 items-center rounded-xl bg-gradient-to-r from-indigo-600 to-blue-600 px-4 text-sm font-semibold text-white shadow-md shadow-indigo-200 dark:shadow-none">
                Save theme
              </button>
            </motion.form>
            <motion.form
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: 0.05 }}
              onSubmit={saveSetting}
              className="grid gap-3 rounded-2xl border border-slate-200 dark:border-gray-700 bg-white dark:bg-gray-900 p-4 shadow-sm sm:grid-cols-[1fr_2fr_auto]"
            >
              <input
                aria-label="Setting key"
                required
                pattern="[a-z][a-z0-9_.-]{1,63}"
                value={settingKey}
                onChange={(e) => setSettingKey(e.target.value)}
                placeholder="setting.key"
                className="h-10 rounded-xl border border-slate-200 dark:border-gray-700 bg-slate-50 dark:bg-gray-800 px-3 text-sm outline-none focus:border-indigo-300 dark:focus:border-indigo-500/50 focus:bg-white dark:focus:bg-gray-800"
              />
              <input
                aria-label="Setting value"
                required
                value={settingValue}
                onChange={(e) => setSettingValue(e.target.value)}
                placeholder="Value (text or JSON)"
                className="h-10 rounded-xl border border-slate-200 dark:border-gray-700 bg-slate-50 dark:bg-gray-800 px-3 text-sm outline-none focus:border-indigo-300 dark:focus:border-indigo-500/50 focus:bg-white dark:focus:bg-gray-800"
              />
              <button className="inline-flex h-10 items-center gap-2 rounded-xl bg-gradient-to-r from-indigo-600 to-blue-600 px-4 text-sm font-semibold text-white shadow-md shadow-indigo-200 dark:shadow-none">
                Save
              </button>
            </motion.form>
          </div>
        )}

        {/* Edit modal */}
        <AnimatePresence>
          {editingProduct && (
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4 backdrop-blur-sm"
              onClick={() => setEditingProduct(null)}
            >
              <motion.form
                initial={{ scale: 0.94, y: 20 }}
                animate={{ scale: 1, y: 0 }}
                exit={{ scale: 0.94, y: 20 }}
                onClick={(e) => e.stopPropagation()}
                onSubmit={saveProduct}
                className="w-full max-w-xl space-y-4 rounded-2xl bg-white dark:bg-gray-900 p-6 shadow-2xl"
                role="dialog"
                aria-modal="true"
              >
                <div className="flex items-center justify-between">
                  <h2 className="flex items-center gap-2 text-lg font-bold text-slate-900 dark:text-white">
                    <Edit3 size={16} className="text-indigo-500" /> Edit Listing
                  </h2>
                  <button
                    type="button"
                    onClick={() => setEditingProduct(null)}
                    className="flex h-8 w-8 items-center justify-center rounded-lg text-slate-400 dark:text-gray-500 hover:bg-slate-100 dark:hover:bg-gray-800"
                  >
                    <X size={16} />
                  </button>
                </div>
                {[
                  { label: "Title", key: "title", type: "text" as const, maxLength: 200 },
                  { label: "Category", key: "category", type: "text" as const, maxLength: 100 },
                  { label: "Price", key: "price", type: "number" as const, min: "0.01", step: "0.01" },
                ].map((f) => (
                  <label key={f.key} className="block text-xs font-semibold text-slate-600 dark:text-gray-300">
                    {f.label}
                    <input
                      required
                      type={f.type}
                      maxLength={f.maxLength}
                      min={f.min}
                      step={f.step}
                      value={(productForm as any)[f.key]}
                      onChange={(e) => setProductForm({ ...productForm, [f.key]: e.target.value })}
                      className="mt-1 h-10 w-full rounded-xl border border-slate-200 dark:border-gray-700 bg-slate-50 dark:bg-gray-800 px-3 text-sm outline-none focus:border-indigo-300 dark:focus:border-indigo-500/50 focus:bg-white dark:focus:bg-gray-800"
                    />
                  </label>
                ))}
                <label className="block text-xs font-semibold text-slate-600 dark:text-gray-300">
                  Description
                  <textarea
                    maxLength={10000}
                    rows={4}
                    value={productForm.description}
                    onChange={(e) => setProductForm({ ...productForm, description: e.target.value })}
                    className="mt-1 w-full rounded-xl border border-slate-200 dark:border-gray-700 bg-slate-50 dark:bg-gray-800 px-3 py-2 text-sm outline-none focus:border-indigo-300 dark:focus:border-indigo-500/50 focus:bg-white dark:focus:bg-gray-800"
                  />
                </label>
                <div className="flex justify-end gap-2 pt-2">
                  <button
                    type="button"
                    onClick={() => setEditingProduct(null)}
                    className="rounded-xl border border-slate-200 dark:border-gray-700 px-4 py-2 text-sm font-medium text-slate-600 dark:text-gray-300 hover:bg-slate-50 dark:hover:bg-gray-800"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={busyId === editingProduct.id}
                    className="rounded-xl bg-gradient-to-r from-indigo-600 to-blue-600 px-4 py-2 text-sm font-semibold text-white shadow-md shadow-indigo-200 dark:shadow-none disabled:opacity-50"
                  >
                    Save Listing
                  </button>
                </div>
              </motion.form>
            </motion.div>
          )}
        </AnimatePresence>

        {/* Filter Bar */}
        {pathname !== "/admin/analytics" && (
          <motion.section
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            className="overflow-hidden rounded-2xl border border-slate-200 dark:border-gray-700 bg-white dark:bg-gray-900 shadow-sm"
          >
            <div className="flex flex-wrap items-center gap-2 border-b border-slate-100 dark:border-gray-800 p-3">
              <div className="relative min-w-[200px] flex-1">
                <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 dark:text-gray-500" />
                <input
                  value={search}
                  onChange={(e) => {
                    setSearch(e.target.value);
                    setPagination((c) => ({ ...c, page: 1 }));
                  }}
                  aria-label={`Search ${title}`}
                  placeholder="Search records..."
                  className="h-9 w-full rounded-lg border border-slate-200 dark:border-gray-700 bg-slate-50 dark:bg-gray-800 pl-9 pr-3 text-xs outline-none transition focus:border-indigo-300 dark:focus:border-indigo-500/50 focus:bg-white dark:focus:bg-gray-800 focus:ring-2 focus:ring-indigo-100 dark:focus:ring-indigo-500/30"
                />
              </div>

              {(kind || isPaymentsPage) && (
                <>
                  <div className="relative">
                    <Filter size={13} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400 dark:text-gray-500" />
                    <select
                      value={statusFilter}
                      onChange={(e) => {
                        setStatusFilter(e.target.value);
                        setPagination((c) => ({ ...c, page: 1 }));
                      }}
                      className="h-9 rounded-lg border border-slate-200 dark:border-gray-700 bg-slate-50 dark:bg-gray-800 pl-7 pr-6 text-xs font-medium text-slate-700 dark:text-gray-200 outline-none focus:border-indigo-300 dark:focus:border-indigo-500/50 focus:bg-white dark:focus:bg-gray-800"
                    >
                      <option value="">All statuses</option>
                      {(isReportPage ? ACTIVITY_TYPES : workflowStatuses).map((s) => <option key={s} value={s}>{s.replace(/_/g, " ")}</option>)}
                    </select>
                  </div>

                  <div className="flex items-center gap-1.5 rounded-lg border border-slate-200 dark:border-gray-700 bg-slate-50 dark:bg-gray-800 px-2.5 py-1.5">
                    <Calendar size={12} className="text-slate-400 dark:text-gray-500" />
                    <input
                      type="date"
                      value={dateFrom}
                      onChange={(e) => {
                        setDateFrom(e.target.value);
                        setPagination((c) => ({ ...c, page: 1 }));
                      }}
                      className="bg-transparent text-xs text-slate-700 dark:text-gray-200 outline-none"
                    />
                    <span className="text-slate-300">→</span>
                    <input
                      type="date"
                      value={dateTo}
                      onChange={(e) => {
                        setDateTo(e.target.value);
                        setPagination((c) => ({ ...c, page: 1 }));
                      }}
                      className="bg-transparent text-xs text-slate-700 dark:text-gray-200 outline-none"
                    />
                    {(dateFrom || dateTo) && (
                      <button
                        onClick={() => { setDateFrom(""); setDateTo(""); }}
                        className="text-slate-400 dark:text-gray-500 hover:text-slate-600 dark:hover:text-white"
                      >
                        <X size={12} />
                      </button>
                    )}
                  </div>
                </>
              )}
            </div>

            {/* Loading */}
            {loading ? (
              <div className="space-y-2 p-4">
                {[0, 1, 2, 3].map((i) => (
                  <div key={i} className="flex animate-pulse items-center gap-3 rounded-xl border border-slate-100 dark:border-gray-800 p-4">
                    <div className="h-10 w-10 rounded-lg bg-slate-100 dark:bg-gray-800" />
                    <div className="flex-1 space-y-2">
                      <div className="h-3 w-1/3 rounded bg-slate-100 dark:bg-gray-800" />
                      <div className="h-2.5 w-2/3 rounded bg-slate-100 dark:bg-gray-800" />
                    </div>
                    <div className="h-6 w-20 rounded-full bg-slate-100 dark:bg-gray-800" />
                  </div>
                ))}
              </div>
            ) : filteredRows.length === 0 ? (
              <div className="flex flex-col items-center justify-center py-16 text-center">
                <div className="mb-3 flex h-14 w-14 items-center justify-center rounded-2xl border border-slate-200 dark:border-gray-700 bg-slate-50 dark:bg-gray-800">
                  <Search size={22} className="text-slate-300" />
                </div>
                <p className="text-sm font-medium text-slate-700 dark:text-gray-200">No records found</p>
                <p className="mt-1 text-xs text-slate-400 dark:text-gray-500">
                  {search ? "Try a different search term" : "Nothing here yet"}
                </p>
              </div>
            ) : kind && viewMode === "board" ? (
              /* ============ BOARD VIEW (FULL HEIGHT COLUMNS) ============ */
              <div className="overflow-x-auto p-4">
                <div className="flex items-stretch gap-4">
                  {boardStatuses.map((status, sIdx) => {
                    const statusRows = filteredRows.filter((row) => String(row.status || "") === status);
                    const c = statusColor(status);
                    const StatusIcon = c.icon;
                    return (
                      <motion.section
                        key={status}
                        initial={{ opacity: 0, y: 20 }}
                        animate={{ opacity: 1, y: 0 }}
                        transition={{ delay: sIdx * 0.06 }}
                        className={`flex h-[calc(100vh-14rem)] w-[min(82vw,320px)] shrink-0 flex-col overflow-hidden rounded-2xl border ${c.border} bg-white/70 dark:bg-gray-900/70 shadow-sm backdrop-blur-xl`}
                      >
                        <header className={`flex flex-shrink-0 items-center justify-between border-b ${c.border} ${c.bg} px-4 py-3`}>
                          <div className="flex items-center gap-2">
                            <span className={`flex h-6 w-6 items-center justify-center rounded-lg ${c.dot} text-white`}>
                              <StatusIcon size={12} />
                            </span>
                            <h2 className={`text-sm font-semibold capitalize ${c.text}`}>{status}</h2>
                          </div>
                          <span className={`rounded-full bg-white dark:bg-gray-900 px-2 py-0.5 text-xs font-semibold ${c.text} shadow-sm`}>
                            {statusRows.length}
                          </span>
                        </header>
                        <div className="min-h-0 flex-1 space-y-3 overflow-y-auto p-3 [scrollbar-width:thin]">
                          <AnimatePresence>
                            {statusRows.map((row) => {
                              const id = String(row.id || "");
                              const image = Array.isArray(row.images) ? String(row.images[0] || "") : String(row.image_url || row.image || "");
                              const name = String(row.title || row.product_name || row.name || `Record ${id}`);
                              const date = row.created_at ? new Date(String(row.created_at)).toLocaleDateString() : "—";
                              return (
                                <motion.article
                                  key={id}
                                  layout
                                  initial={{ opacity: 0, scale: 0.96 }}
                                  animate={{ opacity: 1, scale: 1 }}
                                  exit={{ opacity: 0, scale: 0.96 }}
                                  className="group overflow-hidden rounded-xl border border-slate-200 dark:border-gray-700 bg-white dark:bg-gray-900 shadow-sm transition-shadow hover:shadow-md"
                                >
                                  {kind === "products" && (
                                    <div className="flex gap-3 p-3">
                                      {image ? (
                                        <img
                                          src={image}
                                          alt=""
                                          className="h-20 w-20 shrink-0 rounded-lg bg-slate-100 dark:bg-gray-800 object-cover"
                                          onError={(e) => { (e.currentTarget as HTMLImageElement).src = "https://via.placeholder.com/80"; }}
                                        />
                                      ) : (
                                        <div className="grid h-20 w-20 shrink-0 place-items-center rounded-lg bg-slate-100 dark:bg-gray-800 text-xs text-slate-400 dark:text-gray-500">
                                          <Package size={20} />
                                        </div>
                                      )}
                                      <div className="min-w-0 flex-1">
                                        <h3 className="line-clamp-2 text-sm font-semibold text-slate-900 dark:text-white">{name}</h3>
                                        <p className="mt-1 truncate text-xs text-slate-500 dark:text-gray-400">
                                          {String(row.category || "Uncategorized")} · {date}
                                        </p>
                                        <p className="mt-1 text-sm font-bold text-indigo-600 dark:text-indigo-400">
                                          Rs. {Number(row.price || 0).toLocaleString("en-PK")}
                                        </p>
                                        <p className="truncate text-xs text-slate-500 dark:text-gray-400">
                                          Seller: {String(row.seller_name || row.seller_id || "—")}
                                        </p>
                                      </div>
                                    </div>
                                  )}
                                  {kind === "orders" && (
                                    <div className="space-y-2 p-4">
                                      <div className="flex items-start justify-between gap-3">
                                        <h3 className="font-semibold text-slate-900 dark:text-white">
                                          Order #{id.slice(0, 8)}
                                        </h3>
                                        <span className="text-xs text-slate-400 dark:text-gray-500">{date}</span>
                                      </div>
                                      <p className="text-xs text-slate-600 dark:text-gray-300">
                                        <span className="font-medium text-slate-500 dark:text-gray-400">Buyer:</span>{" "}
                                        {String(row.shipping_name || row.user_id || "—")}
                                      </p>
                                      <p className="text-lg font-bold text-slate-900 dark:text-white">
                                        Rs. {Number(row.total_amount || 0).toLocaleString("en-PK")}
                                      </p>
                                      <p className="text-xs text-slate-500 dark:text-gray-400">
                                        {Array.isArray(row.items) ? `${row.items.length} item(s)` : "Order details"}
                                      </p>
                                    </div>
                                  )}
                                  {kind === "bids" && (
                                    <div className="space-y-2 p-4">
                                      <div className="flex items-start justify-between gap-3">
                                        <h3 className="line-clamp-2 font-semibold text-slate-900 dark:text-white">{name}</h3>
                                        <span className="text-xs text-slate-400 dark:text-gray-500">{date}</span>
                                      </div>
                                      <p className="text-xs text-slate-600 dark:text-gray-300">
                                        <span className="font-medium text-slate-500 dark:text-gray-400">Bidder:</span>{" "}
                                        {String(row.bidder_name || row.bidder_id || "—")}
                                      </p>
                                      <p className="text-sm font-bold text-indigo-600 dark:text-indigo-400">
                                        Current: Rs. {Number(row.bid_amount || row.current_bid || 0).toLocaleString("en-PK")}
                                      </p>
                                      <p className="text-xs text-slate-500 dark:text-gray-400">
                                        Highest: Rs. {Number(row.highest_bid || 0).toLocaleString("en-PK")}
                                      </p>
                                    </div>
                                  )}

                                  <footer className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 dark:border-gray-800 px-3 py-2.5">
                                    {kind === "products" && (
                                      <>
                                        <button
                                          onClick={() => {
                                            setEditingProduct(row);
                                            setProductForm({
                                              title: String(row.title || ""),
                                              category: String(row.category || ""),
                                              price: String(row.price || ""),
                                              description: String(row.description || ""),
                                            });
                                          }}
                                          className="inline-flex items-center gap-1 rounded-lg border border-slate-200 dark:border-gray-700 bg-white dark:bg-gray-900 px-2.5 py-1.5 text-xs font-medium text-slate-600 dark:text-gray-300 transition hover:bg-slate-50 dark:hover:bg-gray-800"
                                        >
                                          <Edit3 size={11} /> Edit
                                        </button>
                                        <div className="flex gap-1.5">
                                          {status === "pending" && (
                                            <>
                                              <button
                                                disabled={busyId === id}
                                                onClick={() => void updateStatus("products", id, "active")}
                                                className="rounded-lg bg-emerald-600 px-2.5 py-1.5 text-xs font-semibold text-white transition hover:bg-emerald-700 disabled:opacity-50"
                                              >
                                                Approve
                                              </button>
                                              <button
                                                disabled={busyId === id}
                                                onClick={() => void updateStatus("products", id, "rejected")}
                                                className="rounded-lg bg-amber-600 px-2.5 py-1.5 text-xs font-semibold text-white transition hover:bg-amber-700 disabled:opacity-50"
                                              >
                                                Reject
                                              </button>
                                            </>
                                          )}
                                          <button
                                            disabled={busyId === id}
                                            onClick={() => void removeListing(id)}
                                            className="rounded-lg border border-slate-200 dark:border-gray-700 px-2.5 py-1.5 text-xs font-medium text-rose-600 dark:text-rose-400 transition hover:bg-rose-50 dark:hover:bg-rose-500/10 disabled:opacity-50"
                                          >
                                            <Trash2 size={11} />
                                          </button>
                                        </div>
                                      </>
                                    )}
                                    {kind === "orders" && (
                                      <select
                                        value={String(row.status || "")}
                                        disabled={busyId === id}
                                        onChange={(e) => void updateStatus("orders", id, e.target.value)}
                                        className="h-8 rounded-lg border border-slate-200 dark:border-gray-700 bg-white dark:bg-gray-900 px-2 text-xs font-medium text-slate-700 dark:text-gray-200 outline-none focus:border-indigo-300 dark:focus:border-indigo-500/50"
                                      >
                                        {workflowStatuses.map((v) => <option key={v} value={v}>{v}</option>)}
                                      </select>
                                    )}
                                    {kind === "bids" && ["New Bids", "Reviewing"].includes(status) && (
                                      <select
                                        value={status}
                                        disabled={busyId === id}
                                        onChange={(e) => void updateStatus("bids", id, e.target.value)}
                                        className="h-8 rounded-lg border border-slate-200 dark:border-gray-700 bg-white dark:bg-gray-900 px-2 text-xs font-medium text-slate-700 dark:text-gray-200 outline-none focus:border-indigo-300 dark:focus:border-indigo-500/50"
                                      >
                                        {(status === "New Bids" ? ["New Bids", "Reviewing", "Rejected"] : ["Reviewing", "Rejected"]).map((v) => (
                                          <option key={v} value={v}>{v}</option>
                                        ))}
                                      </select>
                                    )}
                                    {kind === "bids" && !["New Bids", "Reviewing"].includes(status) && (
                                      <span className="text-xs text-slate-400 dark:text-gray-500">Final: {status}</span>
                                    )}
                                  </footer>
                                </motion.article>
                              );
                            })}
                          </AnimatePresence>
                          {statusRows.length === 0 && (
                            <div className="flex h-full flex-col items-center justify-center rounded-xl border border-dashed border-slate-200 dark:border-gray-700 bg-slate-50/40 dark:bg-gray-800/40 text-center">
                              <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-xl border border-slate-200 dark:border-gray-700 bg-white dark:bg-gray-900">
                                <Inbox size={20} className="text-slate-300" />
                              </div>
                              <p className="text-xs font-medium text-slate-500 dark:text-gray-400">No records</p>
                              <p className="mt-0.5 text-[10px] text-slate-400 dark:text-gray-500">
                                Nothing in {status.toLowerCase()}
                              </p>
                            </div>
                          )}
                        </div>
                      </motion.section>
                    );
                  })}
                </div>
              </div>
            ) : (
              /* ============ LIST VIEW ============ */
              <div className="overflow-x-auto">
                <table className="w-full min-w-[720px] text-left text-sm">
                  <thead className="bg-slate-50 dark:bg-gray-800 text-[10px] uppercase tracking-wider text-slate-500 dark:text-gray-400">
                    <tr>
                      {keys.map((key) => (
                        <th key={key} className="px-4 py-3 font-semibold">{key.replace(/_/g, " ")}</th>
                      ))}
                      <th className="px-4 py-3 font-semibold">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-gray-800">
                    {filteredRows.map((row, index) => {
                      const id = String(row.id || row.key || index);
                      const status = String(row.status || "");
                      return (
                        <motion.tr
                          key={id}
                          initial={{ opacity: 0 }}
                          animate={{ opacity: 1 }}
                          transition={{ delay: index * 0.02 }}
                          className="align-top transition-colors hover:bg-slate-50/70"
                        >
                          {keys.map((key) => (
                            <td key={key} className="max-w-xs px-4 py-3 text-xs text-slate-700 dark:text-gray-200">
                              <span className="line-clamp-2 break-all">{displayValue(row[key])}</span>
                            </td>
                          ))}
                          <td className="px-4 py-3">
                            {kind === "products" && (
                              <div className="flex flex-wrap gap-1.5">
                                <button
                                  onClick={() => {
                                    setEditingProduct(row);
                                    setProductForm({
                                      title: String(row.title || ""),
                                      category: String(row.category || ""),
                                      price: String(row.price || ""),
                                      description: String(row.description || ""),
                                    });
                                  }}
                                  className="rounded-md border border-slate-200 dark:border-gray-700 px-2 py-1 text-[11px] font-medium text-slate-600 dark:text-gray-300 hover:bg-slate-50 dark:hover:bg-gray-800"
                                >
                                  Edit
                                </button>
                                <button
                                  disabled={busyId === id}
                                  onClick={() => void updateStatus("products", id, "active")}
                                  className="rounded-md bg-emerald-600 px-2 py-1 text-[11px] font-semibold text-white disabled:opacity-50"
                                >
                                  Approve
                                </button>
                                <button
                                  disabled={busyId === id}
                                  onClick={() => void updateStatus("products", id, "rejected")}
                                  className="rounded-md bg-amber-600 px-2 py-1 text-[11px] font-semibold text-white disabled:opacity-50"
                                >
                                  Reject
                                </button>
                                <button
                                  disabled={busyId === id}
                                  onClick={() => void removeListing(id)}
                                  className="rounded-md border border-slate-200 dark:border-gray-700 px-2 py-1 text-[11px] font-medium text-rose-600 dark:text-rose-400 disabled:opacity-50"
                                >
                                  Remove
                                </button>
                              </div>
                            )}
                            {kind === "orders" && (
                              <select
                                value={status}
                                disabled={busyId === id}
                                onChange={(e) => void updateStatus("orders", id, e.target.value)}
                                className="rounded-md border border-slate-200 dark:border-gray-700 bg-white dark:bg-gray-900 px-2 py-1 text-xs"
                              >
                                {["pending", "confirmed", "processing", "shipped", "delivered", "cancelled", "returned"].map((v) => (
                                  <option key={v} value={v}>{v}</option>
                                ))}
                              </select>
                            )}
                            {kind === "bids" && ["New Bids", "Reviewing"].includes(status) && (
                              <select
                                value={status}
                                disabled={busyId === id}
                                onChange={(e) => void updateStatus("bids", id, e.target.value)}
                                className="rounded-md border border-slate-200 dark:border-gray-700 bg-white dark:bg-gray-900 px-2 py-1 text-xs"
                              >
                                {(status === "New Bids" ? ["New Bids", "Reviewing", "Rejected"] : ["Reviewing", "Rejected"]).map((v) => (
                                  <option key={v} value={v}>{v}</option>
                                ))}
                              </select>
                            )}
                            {kind === "bids" && !["New Bids", "Reviewing"].includes(status) && (
                              <span className="text-xs text-slate-400 dark:text-gray-500">Final: {status}</span>
                            )}
                            {pathname === "/admin/notifications" && row.id && (
                              <button
                                disabled={busyId === id}
                                onClick={() => void deleteAdminRecord("notifications", id)}
                                className="rounded-md border border-slate-200 dark:border-gray-700 px-2 py-1 text-[11px] font-medium text-rose-600 dark:text-rose-400 disabled:opacity-50"
                              >
                                Delete
                              </button>
                            )}
                            {pathname === "/admin/settings" && row.key && (
                              <button
                                disabled={busyId === id}
                                onClick={() => void deleteAdminRecord("settings", String(row.key))}
                                className="rounded-md border border-slate-200 dark:border-gray-700 px-2 py-1 text-[11px] font-medium text-rose-600 dark:text-rose-400 disabled:opacity-50"
                              >
                                Delete
                              </button>
                            )}
                            {!kind && pathname !== "/admin/notifications" && pathname !== "/admin/settings" && (
                              <span className="text-xs text-slate-400 dark:text-gray-500">View only</span>
                            )}
                          </td>
                        </motion.tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}

            {/* Pagination */}
            {!loading && pagination.total > pagination.pageSize && (
              <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 dark:border-gray-800 px-4 py-3 text-xs">
                <span className="text-slate-500 dark:text-gray-400">
                  Page <span className="font-semibold text-slate-700 dark:text-gray-200">{pagination.page}</span> of{" "}
                  <span className="font-semibold text-slate-700 dark:text-gray-200">{totalPages}</span> ·{" "}
                  <span className="text-slate-400 dark:text-gray-500">{pagination.total} records</span>
                </span>
                <div className="flex gap-1.5">
                  <button
                    disabled={pagination.page <= 1}
                    onClick={() => setPagination((c) => ({ ...c, page: c.page - 1 }))}
                    className="inline-flex items-center gap-1 rounded-lg border border-slate-200 dark:border-gray-700 bg-white dark:bg-gray-900 px-2.5 py-1.5 font-medium text-slate-700 dark:text-gray-200 transition hover:bg-slate-50 dark:hover:bg-gray-800 disabled:cursor-not-allowed disabled:opacity-40"
                  >
                    <ChevronLeft size={12} /> Prev
                  </button>
                  <button
                    disabled={pagination.page >= totalPages}
                    onClick={() => setPagination((c) => ({ ...c, page: c.page + 1 }))}
                    className="inline-flex items-center gap-1 rounded-lg border border-slate-200 dark:border-gray-700 bg-white dark:bg-gray-900 px-2.5 py-1.5 font-medium text-slate-700 dark:text-gray-200 transition hover:bg-slate-50 dark:hover:bg-gray-800 disabled:cursor-not-allowed disabled:opacity-40"
                  >
                    Next <ChevronRight size={12} />
                  </button>
                </div>
              </div>
            )}
          </motion.section>
        )}
      </main>
    </div>
  );
}
