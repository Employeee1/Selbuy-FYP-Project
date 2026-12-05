import { FormEvent, useCallback, useEffect, useMemo, useState } from "react";
import { displayCondition } from "../lib/condition";
import { Link, useLocation, useSearchParams } from "react-router";
import { Check, ExternalLink, Package, Pencil, Power, Search, Trash2, X } from "lucide-react";
import { connectRealtime } from "../lib/realtime";
import { CATEGORY_NAMES } from "../lib/categories";
import ModalShell from "../components/common/ModalShell";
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
  StatusBadge,
  TableSkeleton,
  Tabs,
  Thumb,
} from "./ui";

/* ============================================================
   ADMIN · LISTINGS — moderate, edit and remove marketplace listings
   ============================================================ */

type Product = {
  id: string;
  title: string;
  price: number;
  category?: string;
  condition?: string;
  description?: string;
  status: string;
  rejection_reason?: string | null;
  stock?: number;
  views?: number;
  images?: string[];
  is_auction?: boolean;
  seller_id?: string;
  created_at?: string;
};

type Tab = "" | "pending" | "active" | "inactive" | "rejected" | "removed";
const TABS: { value: Tab; label: string }[] = [
  { value: "", label: "All" },
  { value: "pending", label: "Awaiting review" },
  { value: "active", label: "Live" },
  { value: "inactive", label: "Inactive" },
  { value: "rejected", label: "Rejected" },
  { value: "removed", label: "Removed" },
];
const PAGE_SIZE = 20;

export default function AdminProducts() {
  const { pathname } = useLocation();
  const [params] = useSearchParams();
  const urlQuery = params.get("q") || "";
  const [tab, setTab] = useState<Tab>(pathname.endsWith("/pending") ? "pending" : "");
  const [rows, setRows] = useState<Product[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [searchInput, setSearchInput] = useState(urlQuery);
  const [search, setSearch] = useState(urlQuery);
  const [counts, setCounts] = useState<Record<string, number>>({});
  const [sellers, setSellers] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [editing, setEditing] = useState<Product | null>(null);
  const [rejecting, setRejecting] = useState<Product | null>(null);
  const [rejectReason, setRejectReason] = useState("");
  const [form, setForm] = useState({ title: "", category: "", price: "", description: "" });

  useEffect(() => setTab(pathname.endsWith("/pending") ? "pending" : ""), [pathname]);
  // header search (?q=) fills the search box
  useEffect(() => {
    if (urlQuery) setSearchInput(urlQuery);
  }, [urlQuery]);

  // debounce search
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
      const [list, dash] = await Promise.all([
        adminFetch<{ data: Product[]; pagination?: { total: number } }>(`/admin/products?${q}`),
        adminFetch<{ data: { productStatuses: Record<string, number>; products: number } }>("/admin/dashboard").catch(() => null),
      ]);
      setRows(Array.isArray(list.data) ? list.data : []);
      setTotal(list.pagination?.total ?? list.data?.length ?? 0);
      if (dash) setCounts({ ...dash.data.productStatuses, "": dash.data.products });
    } catch (e) {
      setError(e instanceof Error ? e.message : "Unable to load listings");
    } finally {
      setLoading(false);
    }
  }, [page, tab, search]);

  useEffect(() => {
    void load();
    return connectRealtime((event) => {
      if (event.type === "products") void load();
    });
  }, [load]);

  // seller names (best effort)
  useEffect(() => {
    adminFetch<{ users?: { id: string; name?: string; email?: string }[]; data?: { id: string; name?: string; email?: string }[] }>("/users?role=seller&limit=100")
      .then((r) => {
        const list = r.users || r.data || [];
        setSellers(Object.fromEntries(list.map((u) => [u.id, u.name || u.email || "Seller"])));
      })
      .catch(() => undefined);
  }, []);

  const setStatus = async (p: Product, status: string, msg: string, reason?: string) => {
    setBusyId(p.id);
    setError("");
    try {
      await adminFetch(`/admin/products/${encodeURIComponent(p.id)}/status`, {
        method: "PATCH",
        body: JSON.stringify(reason ? { status, reason } : { status }),
      });
      setNotice(msg);
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Unable to update listing");
    } finally {
      setBusyId("");
    }
  };

  const remove = async (p: Product) => {
    if (!window.confirm(`Permanently remove "${p.title}" from the marketplace?`)) return;
    setBusyId(p.id);
    setError("");
    try {
      await adminFetch(`/admin/products/${encodeURIComponent(p.id)}`, { method: "DELETE" });
      setNotice("Listing removed.");
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Unable to remove listing");
    } finally {
      setBusyId("");
    }
  };

  const openEdit = (p: Product) => {
    setEditing(p);
    setForm({ title: p.title || "", category: p.category || "", price: String(p.price ?? ""), description: p.description || "" });
  };

  const saveEdit = async (e: FormEvent) => {
    e.preventDefault();
    if (!editing) return;
    setBusyId(editing.id);
    setError("");
    try {
      await adminFetch(`/admin/products/${encodeURIComponent(editing.id)}`, {
        method: "PATCH",
        body: JSON.stringify({ ...form, price: Number(form.price) }),
      });
      setEditing(null);
      setNotice("Listing updated.");
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to save listing");
    } finally {
      setBusyId("");
    }
  };

  const tabs = useMemo(() => TABS.map((t) => ({ ...t, count: counts[t.value] })), [counts]);
  const categories = useMemo(() => {
    const list = [...CATEGORY_NAMES];
    if (form.category && !list.includes(form.category)) list.unshift(form.category);
    return list;
  }, [form.category]);

  return (
    <div className="space-y-6 pb-10">
      <PageHeader
        title="Listings"
        description="Approve new listings, keep the catalogue clean and fix listing details."
        actions={<RefreshButton onClick={() => void load()} busy={loading} />}
      />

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
        <div className="flex items-center gap-3 p-4">
          <label className="relative w-full max-w-sm">
            <Search size={15} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
            <input value={searchInput} onChange={(e) => setSearchInput(e.target.value)} placeholder="Search by title or category…" className={`${inputCls} pl-9`} />
          </label>
          <span className="ml-auto hidden text-xs text-gray-400 sm:block">{total.toLocaleString()} listing{total === 1 ? "" : "s"}</span>
        </div>

        {loading && !rows.length ? (
          <TableSkeleton />
        ) : rows.length ? (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[900px] text-sm">
              <thead>
                <tr className="border-y border-gray-100 bg-gray-50/60 text-left text-[11px] font-semibold uppercase tracking-wider text-gray-400 dark:border-white/[0.06] dark:bg-white/[0.02]">
                  <th className="px-5 py-3">Listing</th>
                  <th className="px-5 py-3">Seller</th>
                  <th className="px-5 py-3 text-right">Price</th>
                  <th className="px-5 py-3 text-right">Stock</th>
                  <th className="px-5 py-3">Status</th>
                  <th className="px-5 py-3">Added</th>
                  <th className="px-5 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100 dark:divide-white/[0.05]">
                {rows.map((p) => {
                  const busy = busyId === p.id;
                  return (
                    <tr key={p.id} className="transition hover:bg-gray-50/70 dark:hover:bg-white/[0.02]">
                      <td className="px-5 py-3">
                        <div className="flex items-center gap-3">
                          <Thumb src={p.images?.[0]} alt={p.title} size="h-12 w-12" />
                          <div className="min-w-0">
                            <p className="max-w-[260px] truncate font-semibold text-gray-900 dark:text-white">{p.title}</p>
                            <p className="text-xs text-gray-400">
                              {p.category || "Uncategorised"}
                              {p.condition ? ` · ${displayCondition(p.condition)}` : ""}
                              {p.is_auction ? " · Auction" : ""}
                            </p>
                          </div>
                        </div>
                      </td>
                      <td className="whitespace-nowrap px-5 py-3 text-gray-600 dark:text-gray-300">{(p.seller_id && sellers[p.seller_id]) || "—"}</td>
                      <td className="whitespace-nowrap px-5 py-3 text-right font-semibold tabular-nums text-gray-900 dark:text-white">{pkr(p.price)}</td>
                      <td className="px-5 py-3 text-right tabular-nums text-gray-600 dark:text-gray-300">{p.stock ?? "—"}</td>
                      <td className="px-5 py-3">
                        <StatusBadge status={p.status} label={p.status === "pending" ? "In review" : p.status === "active" ? "Live" : undefined} />
                        {p.status === "rejected" && p.rejection_reason && (
                          <p className="mt-1 max-w-[200px] truncate text-xs text-rose-600 dark:text-rose-400" title={p.rejection_reason}>
                            {p.rejection_reason}
                          </p>
                        )}
                      </td>
                      <td className="whitespace-nowrap px-5 py-3 text-xs text-gray-500">{fmtDate(p.created_at)}</td>
                      <td className="px-5 py-3">
                        <div className="flex items-center justify-end gap-1.5">
                          {p.status === "pending" && (
                            <>
                              <button className={btnPrimary} disabled={busy} onClick={() => void setStatus(p, "active", "Listing approved and now live.")}>
                                <Check size={14} /> Approve
                              </button>
                              <button className={btnDanger} disabled={busy} onClick={() => { setRejectReason(""); setRejecting(p); }}>
                                <X size={14} /> Reject
                              </button>
                            </>
                          )}
                          {p.status === "active" && (
                            <button className={btnSecondary} disabled={busy} onClick={() => void setStatus(p, "inactive", "Listing hidden from the store.")} title="Hide from store">
                              <Power size={14} /> Deactivate
                            </button>
                          )}
                          {["inactive", "rejected", "removed"].includes(p.status) && (
                            <button className={btnSecondary} disabled={busy} onClick={() => void setStatus(p, "active", "Listing is live again.")}>
                              <Check size={14} /> Make live
                            </button>
                          )}
                          <button className={btnSecondary} disabled={busy} onClick={() => openEdit(p)} title="Edit" aria-label="Edit listing">
                            <Pencil size={14} />
                          </button>
                          <Link to={`/product/${p.id}`} target="_blank" className={btnSecondary} title="Open in store" aria-label="Open in store">
                            <ExternalLink size={14} />
                          </Link>
                          <button className={btnDanger} disabled={busy} onClick={() => void remove(p)} title="Delete" aria-label="Delete listing">
                            <Trash2 size={14} />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        ) : (
          <EmptyState title={search ? "No listings match your search" : tab === "pending" ? "No listings waiting for review" : "No listings here"} Icon={Package} />
        )}
        <Pagination page={page} pageSize={PAGE_SIZE} total={total} onPage={setPage} />
      </section>

      {rejecting && (
        <ModalShell onClose={() => setRejecting(null)} ariaLabelledBy="admin-reject-listing-title" contentClassName="max-w-md">
          <form
            onSubmit={(e: FormEvent) => {
              e.preventDefault();
              const reason = rejectReason.trim();
              if (reason.length < 3) return;
              const target = rejecting;
              setRejecting(null);
              void setStatus(target, "rejected", "Listing rejected. The seller has been notified.", reason);
            }}
            className="w-full rounded-2xl bg-white p-6 shadow-2xl dark:bg-gray-900"
          >
            <div className="mb-4 flex items-center justify-between">
              <h3 id="admin-reject-listing-title" className="text-lg font-bold text-gray-900 dark:text-white">Reject listing</h3>
              <button type="button" onClick={() => setRejecting(null)} className="grid h-8 w-8 place-items-center rounded-lg text-gray-400 hover:bg-gray-100 dark:hover:bg-white/5" aria-label="Close">
                <X size={16} />
              </button>
            </div>
            <p className="mb-3 text-sm text-gray-500 dark:text-gray-400">
              Tell the seller why <span className="font-semibold text-gray-800 dark:text-gray-200">"{rejecting.title}"</span> is being rejected. They will see this reason.
            </p>
            <label className="block text-sm font-medium text-gray-700 dark:text-gray-300">
              Reason
              <textarea
                required
                autoFocus
                rows={4}
                minLength={3}
                maxLength={1000}
                value={rejectReason}
                onChange={(e) => setRejectReason(e.target.value)}
                placeholder="e.g. Photos do not match the product title"
                className={`${inputCls} mt-1 h-auto py-2`}
              />
            </label>
            <div className="mt-5 flex justify-end gap-2">
              <button type="button" onClick={() => setRejecting(null)} className={`${btnSecondary} px-4 py-2 text-sm`}>
                Cancel
              </button>
              <button type="submit" disabled={rejectReason.trim().length < 3} className={`${btnDanger} px-4 py-2 text-sm`}>
                <X size={14} /> Reject listing
              </button>
            </div>
          </form>
        </ModalShell>
      )}

      {editing && (
        <ModalShell onClose={() => setEditing(null)} ariaLabelledBy="admin-edit-listing-title" contentClassName="max-w-lg">
          <form onSubmit={saveEdit} className="w-full rounded-2xl bg-white p-6 shadow-2xl dark:bg-gray-900">
            <div className="mb-5 flex items-center justify-between">
              <h3 id="admin-edit-listing-title" className="text-lg font-bold text-gray-900 dark:text-white">Edit listing</h3>
              <button type="button" onClick={() => setEditing(null)} className="grid h-8 w-8 place-items-center rounded-lg text-gray-400 hover:bg-gray-100 dark:hover:bg-white/5" aria-label="Close">
                <X size={16} />
              </button>
            </div>
            <div className="space-y-4">
              <label className="block text-sm font-medium text-gray-700 dark:text-gray-300">
                Title
                <input required maxLength={200} value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} className={`${inputCls} mt-1`} />
              </label>
              <div className="grid grid-cols-2 gap-3">
                <label className="block text-sm font-medium text-gray-700 dark:text-gray-300">
                  Category
                  <select required value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value })} className={`${inputCls} mt-1`}>
                    {categories.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="block text-sm font-medium text-gray-700 dark:text-gray-300">
                  Price (Rs.)
                  <input required type="number" min={1} step="1" value={form.price} onChange={(e) => setForm({ ...form, price: e.target.value })} className={`${inputCls} mt-1`} />
                </label>
              </div>
              <label className="block text-sm font-medium text-gray-700 dark:text-gray-300">
                Description
                <textarea rows={5} maxLength={10000} value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} className={`${inputCls} mt-1 h-auto py-2`} />
              </label>
            </div>
            <div className="mt-6 flex justify-end gap-2">
              <button type="button" onClick={() => setEditing(null)} className={`${btnSecondary} px-4 py-2 text-sm`}>
                Cancel
              </button>
              <button type="submit" disabled={busyId === editing.id} className={`${btnPrimary} px-4 py-2 text-sm`}>
                Save changes
              </button>
            </div>
          </form>
        </ModalShell>
      )}
    </div>
  );
}
