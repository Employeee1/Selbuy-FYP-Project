// @ts-nocheck
import React, { useState, useEffect, useCallback, useMemo, useRef, ReactNode } from "react";
import { createPortal } from "react-dom";
import {
  Search, MoreVertical, Shield, CheckCircle2, XCircle, Clock, Ban,
  Eye, Edit3, Key, RefreshCw, ChevronLeft, ChevronRight, Users,
  UserCheck, UserX, Settings, Lock, ShoppingBag, Package, Wallet,
} from "lucide-react";
import { API_BASE as API_ROOT } from "../lib/api";
import { connectRealtime } from "../lib/realtime";

/* ============================================================================
   MODAL SHELL
   ============================================================================ */
function ModalShell({ children, onClose }: { children: ReactNode; onClose: () => void }) {
  useEffect(() => {
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = prev;
    };
  }, []);

  if (typeof document === "undefined") return null;

  return createPortal(
    <div
      className="fixed inset-0 z-[100000] flex items-start justify-center overflow-y-auto bg-black/55 backdrop-blur-[6px] p-3 sm:p-4 sm:pt-10"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
    >
      <div onClick={(e) => e.stopPropagation()} className="w-full flex justify-center">
        {children}
      </div>
    </div>,
    document.body
  );
}

function ModalCard({
  title,
  subtitle,
  onClose,
  children,
  footer,
  maxWidth = "max-w-2xl",
}: {
  title: string;
  subtitle?: string;
  onClose: () => void;
  children: ReactNode;
  footer?: ReactNode;
  maxWidth?: string;
}) {
  return (
    <div
      className={`bg-white dark:bg-gray-900 rounded-2xl shadow-2xl w-full ${maxWidth} max-h-[90vh] flex flex-col overflow-hidden`}
    >
      <div className="shrink-0 bg-[#0f172a] dark:bg-gray-950 px-6 py-4 flex items-center justify-between rounded-t-2xl">
        <div>
          <h2 className="text-base font-semibold text-white tracking-tight">{title}</h2>
          {subtitle && <p className="text-xs text-slate-400 dark:text-gray-500 mt-0.5">{subtitle}</p>}
        </div>
        <button
          type="button"
          onClick={onClose}
          className="flex h-8 w-8 items-center justify-center rounded-full bg-white/10 dark:bg-gray-900/10 text-white/80 hover:bg-white/20 hover:text-white transition"
        >
          <XCircle size={18} />
        </button>
      </div>
      <div className="flex-1 overflow-y-auto px-6 py-5">{children}</div>
      {footer && (
        <div className="shrink-0 border-t border-gray-100 dark:border-gray-800 px-6 py-4 flex justify-end gap-3 bg-white dark:bg-gray-900">
          {footer}
        </div>
      )}
    </div>
  );
}

const fieldLabel = "block text-sm font-medium text-slate-700 dark:text-gray-300 mb-1.5";
const btnCancel =
  "px-4 py-2.5 text-sm font-medium text-slate-600 hover:bg-gray-100 dark:text-gray-300 dark:hover:bg-white/10 rounded-xl border border-gray-200 dark:border-gray-700 transition";
const btnPrimary =
  "px-5 py-2.5 text-sm font-medium text-white bg-[#0f172a] hover:bg-slate-800 rounded-xl disabled:opacity-60 flex items-center gap-2 transition shadow-sm";

/* ============================================================================
   API + HELPERS
   ============================================================================ */
const API_BASE = `${API_ROOT}/users`;

const getAuthHeaders = () => {
  let token = localStorage.getItem("token") || localStorage.getItem("accessToken");

  if (!token) {
    try {
      const u = JSON.parse(localStorage.getItem("user") || "{}");
      token = u.token || u.accessToken || u.access_token || null;
    } catch {
      token = null;
    }
  }

  return {
    "Content-Type": "application/json",
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
  };
};

const getCurrentUser = () => {
  try {
    return JSON.parse(localStorage.getItem("user") || "{}");
  } catch {
    return {};
  }
};

/* Default Permissions */
const DEFAULT_SELLER_PERMISSIONS = {
  dashboard: { view: true },
  products: { view: true, add: true, edit: true, delete: false },
  orders: { view: true, edit: false },
  bidding: { view: true, add: true },
  analytics: { view: true },
  earnings: { view: true },
  payments: { view: false },
  wallet: { view: true },
  marketplace: { view: true },
  wishlist: { view: true },
  profile: { view: true, edit: true },
  reports: { view: false },
  settings: { view: true },
};

const DEFAULT_BUYER_PERMISSIONS = {
  dashboard: { view: true },
  products: { view: false },
  orders: { view: true, edit: false },
  bidding: { view: true, add: true },
  analytics: { view: false },
  earnings: { view: false },
  payments: { view: false },
  wallet: { view: true },
  marketplace: { view: true },
  wishlist: { view: true },
  profile: { view: true, edit: true },
  reports: { view: false },
  settings: { view: true },
};

const PERMISSION_MODULES = [
  { key: "dashboard", label: "Dashboard", actions: ["view"] },
  { key: "products", label: "Products", actions: ["view", "add", "edit", "delete"] },
  { key: "orders", label: "Orders", actions: ["view", "edit"] },
  { key: "bidding", label: "Bidding", actions: ["view", "add"] },
  { key: "analytics", label: "Analytics", actions: ["view"] },
  { key: "earnings", label: "Earnings", actions: ["view"] },
  { key: "payments", label: "Payments", actions: ["view"] },
  { key: "wallet", label: "Wallet", actions: ["view"] },
  { key: "marketplace", label: "Marketplace", actions: ["view"] },
  { key: "wishlist", label: "Wishlist", actions: ["view"] },
  { key: "profile", label: "Profile", actions: ["view", "edit"] },
  { key: "reports", label: "Reports", actions: ["view"] },
  { key: "settings", label: "Settings", actions: ["view"] },
  { key: "users", label: "User Management", actions: ["view", "manage", "delete"] },
  { key: "site_settings", label: "Site Settings", actions: ["view", "edit"] },
  { key: "notifications", label: "Notifications", actions: ["view", "manage"] },
];

/* ============================================================================
   STATUS BADGE
   ============================================================================ */
const StatusBadge = ({ status }: { status: string }) => {
  const map: Record<string, string> = {
    active: "bg-emerald-50 dark:bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-500/30",
    pending: "bg-amber-50 dark:bg-amber-500/10 text-amber-700 dark:text-amber-300 border-amber-200 dark:border-amber-500/30",
    blocked: "bg-rose-50 dark:bg-rose-500/10 text-rose-700 dark:text-rose-300 border-rose-200 dark:border-rose-500/30",
    suspended: "bg-rose-50 dark:bg-rose-500/10 text-rose-700 dark:text-rose-300 border-rose-200 dark:border-rose-500/30",
    inactive: "bg-gray-100 dark:bg-gray-800 text-gray-600 dark:text-gray-300 border-gray-200 dark:border-gray-700",
  };

  const key = (status || "inactive").toLowerCase();

  return (
    <span
      className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-medium border whitespace-nowrap capitalize ${
        map[key] || map.inactive
      }`}
    >
      {key === "active" && <CheckCircle2 size={12} />}
      {key === "pending" && <Clock size={12} />}
      {(key === "blocked" || key === "suspended") && <Ban size={12} />}
      {status}
    </span>
  );
};

/* ============================================================================
   ANALYTICS CARD
   ============================================================================ */
const AnalyticsCard = ({ title, value, icon: Icon, tint, active, onClick }: any) => (
  <button
    type="button"
    onClick={onClick}
    className={`group relative flex flex-col items-start overflow-hidden rounded-xl border px-3 py-2.5 text-left transition-all duration-200
      ${
        active
          ? "border-indigo-300 dark:border-indigo-500/30 bg-indigo-50/70 dark:bg-indigo-500/10 shadow-sm"
          : "border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-900 hover:border-gray-300 hover:shadow-sm"
      }`}
  >
    <span className={`absolute inset-x-0 top-0 h-0.5 ${tint.bar} ${active ? "opacity-100" : "opacity-0 group-hover:opacity-60"}`} />
    <div className="mb-1 flex w-full items-center justify-between">
      <span className="text-[10px] font-semibold uppercase tracking-wider text-gray-500 dark:text-gray-400">{title}</span>
      <div className={`flex h-6 w-6 items-center justify-center rounded-md ${tint.chip}`}>
        <Icon size={13} className={tint.icon} />
      </div>
    </div>
    <span className="text-xl font-bold tabular-nums text-gray-800 dark:text-gray-100">{value ?? 0}</span>
  </button>
);

const TINTS = {
  brand: { chip: "bg-indigo-50 dark:bg-indigo-500/10", icon: "text-indigo-500", bar: "bg-indigo-500" },
  success: { chip: "bg-emerald-50 dark:bg-emerald-500/10", icon: "text-emerald-600 dark:text-emerald-400", bar: "bg-emerald-500" },
  neutral: { chip: "bg-gray-100 dark:bg-gray-800", icon: "text-gray-500 dark:text-gray-400", bar: "bg-gray-400" },
  indigo: { chip: "bg-blue-50 dark:bg-blue-500/10", icon: "text-blue-600 dark:text-blue-400", bar: "bg-blue-500" },
  violet: { chip: "bg-violet-50 dark:bg-violet-500/10", icon: "text-violet-600 dark:text-violet-400", bar: "bg-violet-500" },
};

/* ============================================================================
   MANAGE PERMISSIONS MODAL
   ============================================================================ */
const ManagePermissionsModal = ({ open, onClose, user, onSuccess }: any) => {
  const [loading, setLoading] = useState(false);
  const [perms, setPerms] = useState<any>({});
  const [pages, setPages] = useState<Array<{ key: string; label: string }>>([]);
  const [actions, setActions] = useState<Array<{ key: string; label: string }>>([]);

  useEffect(() => {
    if (!open || !user) return;
    const userId = user.id || user._id;
    setPerms(user.effectivePermissions || user.permissions || {});
    void Promise.all([
      fetch(`${API_BASE}/permissions/catalog`, { headers: getAuthHeaders(), cache: "no-store" }),
      userId ? fetch(`${API_BASE}/${userId}/permissions`, { headers: getAuthHeaders(), cache: "no-store" }) : null,
    ]).then(async ([catalogResponse, permissionsResponse]) => {
      const catalogPayload = await catalogResponse.json();
      if (!catalogResponse.ok || !catalogPayload.success) throw new Error(catalogPayload.message || "Unable to load permission catalog");
      setPages(catalogPayload.pages || []);
      setActions(catalogPayload.actions || []);
      if (permissionsResponse) {
        const permissionPayload = await permissionsResponse.json();
        if (permissionPayload.success) {
          setPerms(permissionPayload.user?.effectivePermissions || permissionPayload.user?.permissions || {});
        }
      }
    }).catch((error) => alert(error instanceof Error ? error.message : "Unable to load permissions"));
  }, [user, open]);

  const toggle = (module: string, action: string) => {
    setPerms((prev: any) => {
      const current = prev[module] || {};
      const value = !current[action];
      const updated: any = { ...current, [action]: value };

      if (value && ["add", "edit", "delete"].includes(action)) {
        updated.view = true;
      }
      if (action === "view" && !value) {
        updated.add = false;
        updated.edit = false;
        updated.delete = false;
      }
      return { ...prev, [module]: updated };
    });
  };

  const handleSave = async () => {
    if (!user) return;

    const userId = user.id || user._id;
    if (!userId) {
      alert("User ID not found");
      return;
    }

    setLoading(true);
    try {
      const res = await fetch(`${API_BASE}/${userId}/permissions`, {
        method: "PUT",
        headers: getAuthHeaders(),
        body: JSON.stringify({ permissions: perms }),
      });

      const data = await res.json();
      if (!res.ok || !data.success) {
        throw new Error(data.message || "Failed to save permissions");
      }

      alert("Permissions updated successfully!");
      onSuccess();
      onClose();
      window.dispatchEvent(new CustomEvent("elexoft:user-updated"));
    } catch (err: any) {
      console.error("Save error:", err);
      alert(err.message || "Something went wrong");
    } finally {
      setLoading(false);
    }
  };

  if (!open || !user) return null;

  return (
    <ModalShell onClose={onClose}>
      <ModalCard
        title="Manage Permissions"
        subtitle={`${user.name || "User"} • ${user.role || ""}`}
        onClose={onClose}
        maxWidth="max-w-2xl"
        footer={
          <>
            <button type="button" onClick={onClose} className={btnCancel}>
              Cancel
            </button>
            <button type="button" onClick={handleSave} disabled={loading} className={btnPrimary}>
              {loading && <RefreshCw size={16} className="animate-spin" />}
              Save Permissions
            </button>
          </>
        }
      >
        <div className="mb-3 grid gap-2 rounded-xl border border-indigo-100 dark:border-indigo-500/30 bg-indigo-50/60 dark:bg-indigo-500/10 p-3 text-xs text-indigo-700 dark:text-indigo-300">
          Permissions are loaded from the database. Changes apply immediately after saving.
        </div>
        <div className="overflow-x-auto">
          <div className="min-w-[620px]">
            <div
              className="mb-3 grid gap-3 text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-gray-400"
              style={{ gridTemplateColumns: `minmax(150px,1fr) repeat(${Math.max(actions.length, 1)},72px)` }}
            >
              <div>Page</div>
              {actions.map((action) => <div key={action.key} className="text-center">{action.label}</div>)}
            </div>
            <div className="space-y-2">
          {pages.map((page) => (
            <div
              key={page.key}
              className="grid items-center gap-3 rounded-xl border border-gray-200 dark:border-gray-700 p-3 hover:bg-gray-50 dark:hover:bg-gray-800"
              style={{ gridTemplateColumns: `minmax(150px,1fr) repeat(${Math.max(actions.length, 1)},72px)` }}
            >
              <div className="text-sm font-medium text-slate-700 dark:text-gray-200">{page.label}</div>
              {actions.map((action) => (
                <div key={action.key} className="flex justify-center">
                  <input
                    type="checkbox"
                    checked={!!perms[page.key]?.[action.key]}
                    onChange={() => toggle(page.key, action.key)}
                    className="h-4 w-4 cursor-pointer rounded border-gray-300 dark:border-gray-600 text-violet-500 focus:ring-violet-500"
                  />
                </div>
              ))}
            </div>
          ))}
            </div>
          </div>
        </div>
      </ModalCard>
    </ModalShell>
  );
};

const ManageRolePermissionsModal = ({ open, onClose }: { open: boolean; onClose: () => void }) => {
  const [role, setRole] = useState("seller");
  const [pages, setPages] = useState<Array<{ key: string; label: string }>>([]);
  const [actions, setActions] = useState<Array<{ key: string; label: string }>>([]);
  const [perms, setPerms] = useState<Record<string, Record<string, boolean>>>({});
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!open) return;
    let active = true;
    void fetch(`${API_BASE}/roles/${encodeURIComponent(role)}/permissions`, { headers: getAuthHeaders(), cache: "no-store" })
      .then(async (response) => {
        const payload = await response.json();
        if (!response.ok || !payload.success) throw new Error(payload.message || "Unable to load role permissions");
        if (active) {
          setPages(payload.pages || []);
          setActions(payload.actions || []);
          setPerms(payload.permissions || {});
        }
      })
      .catch((error) => {
        if (active) alert(error instanceof Error ? error.message : "Unable to load role permissions");
      });
    return () => { active = false; };
  }, [open, role]);

  const toggle = (pageKey: string, actionKey: string) => {
    setPerms((previous) => ({
      ...previous,
      [pageKey]: { ...(previous[pageKey] || {}), [actionKey]: !(previous[pageKey]?.[actionKey] === true) },
    }));
  };
  const save = async () => {
    setLoading(true);
    try {
      const response = await fetch(`${API_BASE}/roles/${encodeURIComponent(role)}/permissions`, {
        method: "PUT",
        headers: getAuthHeaders(),
        body: JSON.stringify({ permissions: perms }),
      });
      const payload = await response.json();
      if (!response.ok || !payload.success) throw new Error(payload.message || "Unable to save role permissions");
      alert("Role permissions updated successfully!");
      window.dispatchEvent(new CustomEvent("elexoft:user-updated"));
      onClose();
    } catch (error) {
      alert(error instanceof Error ? error.message : "Unable to save role permissions");
    } finally {
      setLoading(false);
    }
  };
  if (!open) return null;

  return (
    <ModalShell onClose={onClose}>
      <ModalCard
        title="Manage Role Permissions"
        subtitle="Database-driven role defaults"
        onClose={onClose}
        maxWidth="max-w-3xl"
        footer={<><button type="button" onClick={onClose} className={btnCancel}>Cancel</button><button type="button" onClick={save} disabled={loading} className={btnPrimary}>{loading && <RefreshCw size={16} className="animate-spin" />}Save Role Permissions</button></>}
      >
        <div className="mb-5">
          <label className={fieldLabel}>Role</label>
          <select value={role} onChange={(event) => setRole(event.target.value)} className="h-11 w-full rounded-xl border border-gray-200 px-3 text-sm dark:border-gray-700 dark:bg-gray-800 dark:text-white">
            <option value="buyer">Buyer</option>
            <option value="seller">Seller</option>
            <option value="staff">Staff / Operations</option>
            <option value="individual_seller">Individual Seller</option>
            <option value="business_seller">Business Seller</option>
          </select>
        </div>
        <div className="overflow-x-auto">
          <div className="min-w-[620px]">
            <div className="mb-3 grid gap-3 text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-gray-400" style={{ gridTemplateColumns: `minmax(150px,1fr) repeat(${Math.max(actions.length, 1)},72px)` }}>
              <div>Page</div>{actions.map((action) => <div key={action.key} className="text-center">{action.label}</div>)}
            </div>
            <div className="space-y-2">
              {pages.map((page) => (
                <div key={page.key} className="grid items-center gap-3 rounded-xl border border-gray-200 dark:border-gray-700 p-3" style={{ gridTemplateColumns: `minmax(150px,1fr) repeat(${Math.max(actions.length, 1)},72px)` }}>
                  <div className="text-sm font-medium text-slate-700 dark:text-gray-200">{page.label}</div>
                  {actions.map((action) => (
                    <div key={action.key} className="flex justify-center">
                      <input type="checkbox" checked={perms[page.key]?.[action.key] === true} onChange={() => toggle(page.key, action.key)} className="h-4 w-4 cursor-pointer rounded border-gray-300 dark:border-gray-600 text-violet-500" />
                    </div>
                  ))}
                </div>
              ))}
            </div>
          </div>
        </div>
      </ModalCard>
    </ModalShell>
  );
};

type ManagedAccount = {
  id?: string;
  _id?: string;
  name?: string;
  email?: string;
  role?: string;
  seller_type?: string | null;
};

const ManageAccountModal = ({
  open,
  onClose,
  user,
  onSuccess,
}: {
  open: boolean;
  onClose: () => void;
  user: ManagedAccount | null;
  onSuccess: () => void | Promise<void>;
}) => {
  const [role, setRole] = useState("buyer");
  const [sellerType, setSellerType] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!open || !user) return;
    setRole(user.role || "buyer");
    setSellerType(user.seller_type || "");
    setError("");
  }, [open, user]);

  const save = async () => {
    if (!user) return;
    setLoading(true);
    setError("");
    try {
      const response = await fetch(`${API_BASE}/${user.id || user._id}`, {
        method: "PUT",
        headers: getAuthHeaders(),
        body: JSON.stringify({
          role,
          seller_type: role === "seller" ? sellerType : null,
        }),
      });
      const result = await response.json();
      if (!response.ok || !result.success) {
        throw new Error(result.message || "Unable to update account role");
      }
      onSuccess();
      onClose();
    } catch (saveError) {
      setError(saveError instanceof Error ? saveError.message : "Unable to update account role");
    } finally {
      setLoading(false);
    }
  };

  if (!open || !user) return null;

  return (
    <ModalShell onClose={onClose}>
      <ModalCard
        title="Manage Account Role"
        subtitle={`${user.name || "User"} • ${user.email || ""}`}
        onClose={onClose}
        maxWidth="max-w-lg"
        footer={
          <>
            <button type="button" onClick={onClose} className={btnCancel}>Cancel</button>
            <button type="button" onClick={save} disabled={loading || (role === "seller" && !sellerType)} className={btnPrimary}>
              {loading && <RefreshCw size={16} className="animate-spin" />}
              Save role
            </button>
          </>
        }
      >
        {error && <p role="alert" className="mb-4 rounded-lg bg-rose-50 dark:bg-rose-500/10 p-3 text-sm text-rose-700 dark:text-rose-300">{error}</p>}
        <label className={fieldLabel}>
          Account role
          <select value={role} onChange={(event) => setRole(event.target.value)} className="mt-1 w-full rounded-lg border border-gray-300 dark:border-gray-600 px-3 py-2">
            <option value="buyer">Buyer</option>
            <option value="seller">Seller</option>
          </select>
        </label>
        {role === "seller" && (
          <label className={`${fieldLabel} mt-4`}>
            Seller type
            <select required value={sellerType} onChange={(event) => setSellerType(event.target.value)} className="mt-1 w-full rounded-lg border border-gray-300 dark:border-gray-600 px-3 py-2">
              <option value="">Select seller type</option>
              <option value="individual">Individual seller</option>
              <option value="business">Business seller</option>
            </select>
          </label>
        )}
        <p className="mt-4 text-xs text-gray-500 dark:text-gray-400">
          Seller type controls listing rules and auction eligibility. Administrator accounts cannot be reassigned here.
        </p>
      </ModalCard>
    </ModalShell>
  );
};

/* ============================================================================
   USER PROFILE MODAL
   ============================================================================ */
const UserProfileDrawer = ({
  userId,
  open,
  onClose,
}: {
  userId: string | null;
  open: boolean;
  onClose: () => void;
}) => {
  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!open || !userId) return;
    setLoading(true);
    setData(null);
    fetch(`${API_BASE}/${userId}`, { headers: getAuthHeaders() })
      .then((r) => r.json())
      .then((d) => {
        if (d.success) setData(d);
      })
      .finally(() => setLoading(false));
  }, [userId, open]);

  if (!open) return null;

  const user = data?.user || data?.data;

  return (
    <ModalShell onClose={onClose}>
      <ModalCard
        title="User Profile"
        onClose={onClose}
        maxWidth="max-w-lg"
        footer={
          <button type="button" onClick={onClose} className={btnCancel}>
            Close
          </button>
        }
      >
        {loading || !user ? (
          <div className="py-12 flex justify-center">
            <RefreshCw className="animate-spin text-gray-400 dark:text-gray-500" size={28} />
          </div>
        ) : (
          <div className="space-y-6">
            <div className="flex items-start gap-4">
              <div className="w-16 h-16 rounded-full bg-gradient-to-br from-violet-500 to-indigo-600 flex items-center justify-center text-white text-xl font-bold shrink-0">
                {(user.name || "?")[0]}
              </div>
              <div className="flex-1 min-w-0 pt-0.5">
                <h3 className="text-lg font-semibold text-slate-900 dark:text-white truncate">
                  {user.name}
                </h3>
                <p className="text-sm text-slate-500 dark:text-gray-400 truncate">{user.email}</p>
                <div className="flex flex-wrap gap-2 mt-2">
                  <StatusBadge status={user.status || "inactive"} />
                  <span className="inline-flex items-center px-2.5 py-1 rounded-full text-xs font-medium bg-slate-100 dark:bg-gray-800 text-slate-700 dark:text-gray-200 capitalize">
                    {user.role}
                  </span>
                </div>
              </div>
            </div>

            <div>
              <label className={fieldLabel}>Permissions</label>
              {user.role === "admin" ? (
                <span className="inline-flex items-center px-2.5 py-1 rounded-full text-xs font-medium bg-emerald-50 dark:bg-emerald-500/10 text-emerald-700 dark:text-emerald-300">
                  Full Access (Admin)
                </span>
              ) : user.permissions && Object.keys(user.permissions).length > 0 ? (
                <div className="space-y-1.5 mt-1">
                  {Object.entries(user.permissions).map(([mod, actions]: any) => {
                    if (!actions || typeof actions !== "object") return null;
                    const enabled = Object.entries(actions)
                      .filter(([, v]) => v)
                      .map(([k]) => k);
                    if (enabled.length === 0) return null;
                    return (
                      <div key={mod} className="text-sm text-slate-600 dark:text-gray-300">
                        <span className="font-medium text-slate-800 dark:text-gray-100">{mod}: </span>
                        {enabled.join(", ")}
                      </div>
                    );
                  })}
                </div>
              ) : (
                <p className="text-sm text-slate-400 dark:text-gray-500">No custom permissions</p>
              )}
            </div>
          </div>
        )}
      </ModalCard>
    </ModalShell>
  );
};

/* ============================================================================
   MAIN PAGE
   ============================================================================ */
export default function UserManagement() {
  const [users, setUsers] = useState<any[]>([]);
  const [analytics, setAnalytics] = useState<any>({});
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("");
  const [roleFilter, setRoleFilter] = useState("");
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [viewUserId, setViewUserId] = useState<string | null>(null);
  const [managePermsUser, setManagePermsUser] = useState<any>(null);
  const [manageAccountUser, setManageAccountUser] = useState<ManagedAccount | null>(null);
  const [manageRolePerms, setManageRolePerms] = useState(false);

  const currentUser = useMemo(() => getCurrentUser(), []);
  const isAdmin = String(currentUser?.role || "").toLowerCase() === "admin";
  const canViewUsers = isAdmin || currentUser?.permissions?.users?.view === true;
  const canManageUsers = isAdmin || currentUser?.permissions?.users?.manage === true;
  const fetchUsersRef = useRef<() => Promise<void>>(async () => {});

  const fetchUsers = useCallback(async () => {
    setLoading(true);
    setLoadError("");
    try {
      const params = new URLSearchParams({
        page: String(page),
        limit: "15",
      });
      if (search) params.set("search", search);
      if (statusFilter) params.set("status", statusFilter);
      if (roleFilter) params.set("role", roleFilter);

      const res = await fetch(`${API_BASE}?${params}`, {
        headers: getAuthHeaders(),
      });
      const data = await res.json();

      if (!res.ok || !data.success) {
        throw new Error(data.message || "Unable to load users");
      }
      if (data.success) {
        const list = data.users || data.data || [];
        const sorted = [...list].sort((a: any, b: any) => {
          const adminOrder = Number(b.role === "admin") - Number(a.role === "admin");
          return adminOrder || String(a.role || "").localeCompare(String(b.role || ""));
        });
        setUsers(sorted);
        setAnalytics(data.analytics || {});
        setTotalPages(data.totalPages || 1);
      }
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : "Unable to load users");
    } finally {
      setLoading(false);
    }
  }, [page, search, statusFilter, roleFilter]);

  useEffect(() => {
    fetchUsersRef.current = fetchUsers;
  }, [fetchUsers]);

  useEffect(() => {
    if (!canViewUsers) return;
    fetchUsers();
  }, [fetchUsers, canViewUsers]);

  useEffect(() => {
    if (!canViewUsers) return;
    return connectRealtime((event) => {
      if (event.type === "users") void fetchUsersRef.current();
    });
  }, [canViewUsers]);

  const handleStatusChange = async (userId: string, status: string) => {
    const target = users.find((u) => (u.id || u._id) === userId);
    if (target?.role === "admin") {
      alert("Admin account cannot be modified.");
      return;
    }
    if (!window.confirm(`Set this user to "${status}"?`)) return;

    try {
      const res = await fetch(`${API_BASE}/${userId}`, {
        method: "PUT",
        headers: getAuthHeaders(),
        body: JSON.stringify({ status }),
      });
      const data = await res.json();
      if (data.success) {
        fetchUsers();
      } else {
        alert(data.message || "Failed to update status");
      }
    } catch (err: any) {
      alert(err.message || "Something went wrong");
    }
  };

  if (!canViewUsers) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-white dark:bg-gray-950">
        <div className="text-center">
          <Lock className="mx-auto mb-3 text-gray-400 dark:text-gray-500" size={40} />
          <p className="text-lg font-medium text-gray-700 dark:text-gray-200">
            You do not have permission to view User Management
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen w-full bg-white dark:bg-gray-950 p-3 md:p-4 lg:p-5">
      <div className="mx-auto flex w-full max-w-7xl flex-col gap-3">
        {/* Header */}
        <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h1 className="text-xl font-bold text-gray-800 dark:text-gray-100">User Management</h1>
            <p className="mt-0.5 text-xs text-gray-500 dark:text-gray-400">
              Manage sellers, buyers, account status & granular permissions
            </p>
          </div>
          {isAdmin && (
            <button
              type="button"
              onClick={() => setManageRolePerms(true)}
              className="inline-flex items-center gap-2 rounded-xl border border-violet-200 dark:border-violet-500/30 bg-violet-50 dark:bg-violet-500/10 px-4 py-2.5 text-sm font-semibold text-violet-700 dark:text-violet-300 hover:bg-violet-100 dark:hover:bg-violet-500/10"
            >
              <Key size={16} /> Manage Role Permissions
            </button>
          )}
        </div>

        {/* Analytics */}
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 xl:grid-cols-6">
          <AnalyticsCard
            title="Total Users"
            value={analytics.totalUsers}
            icon={Users}
            tint={TINTS.brand}
            active={!statusFilter && !roleFilter}
            onClick={() => {
              setStatusFilter("");
              setRoleFilter("");
            }}
          />
          <AnalyticsCard
            title="Sellers"
            value={analytics.sellers}
            icon={Package}
            tint={TINTS.violet}
            active={roleFilter === "seller"}
            onClick={() => setRoleFilter((p) => (p === "seller" ? "" : "seller"))}
          />
          <AnalyticsCard
            title="Administrators"
            value={analytics.administrators}
            icon={Shield}
            tint={TINTS.violet}
            active={roleFilter === "admin"}
            onClick={() => setRoleFilter((p) => (p === "admin" ? "" : "admin"))}
          />
          <AnalyticsCard
            title="Buyers"
            value={analytics.buyers}
            icon={ShoppingBag}
            tint={TINTS.indigo}
            active={roleFilter === "buyer"}
            onClick={() => setRoleFilter((p) => (p === "buyer" ? "" : "buyer"))}
          />
          <AnalyticsCard
            title="Active"
            value={analytics.activeUsers}
            icon={UserCheck}
            tint={TINTS.success}
            active={statusFilter === "active"}
            onClick={() => setStatusFilter((p) => (p === "active" ? "" : "active"))}
          />
          <AnalyticsCard
            title="Blocked"
            value={analytics.blockedUsers}
            icon={UserX}
            tint={TINTS.neutral}
            active={statusFilter === "blocked"}
            onClick={() => setStatusFilter((p) => (p === "blocked" ? "" : "blocked"))}
          />
        </div>

        {loadError && (
          <div role="alert" className="flex items-center justify-between gap-3 rounded-xl border border-rose-200 dark:border-rose-500/30 bg-rose-50 dark:bg-rose-500/10 px-4 py-3 text-sm text-rose-700 dark:text-rose-300">
            <span>{loadError}</span>
            <button type="button" onClick={() => void fetchUsers()} className="shrink-0 font-semibold underline">Retry</button>
          </div>
        )}

        {/* Filters */}
        <div className="flex flex-col gap-2 rounded-xl border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-900 p-3 shadow-sm lg:flex-row lg:items-center">
          <div className="relative flex-1">
            <Search size={18} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-gray-400 dark:text-gray-500" />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search by name or email..."
              className="w-full rounded-lg border border-gray-300 dark:border-gray-600 bg-transparent py-2.5 pl-10 pr-4 text-sm text-gray-800 dark:text-gray-100 placeholder:text-gray-400 focus:border-indigo-300 dark:focus:border-indigo-500/50 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
            />
          </div>
          <div className="flex flex-wrap gap-2">
            <select
              value={roleFilter}
              onChange={(e) => {
                setRoleFilter(e.target.value);
                setPage(1);
              }}
              className="rounded-lg border border-gray-300 dark:border-gray-600 bg-transparent px-3 py-2 text-sm text-gray-700 dark:text-gray-200 focus:border-indigo-300 dark:focus:border-indigo-500/50 focus:outline-none"
            >
              <option value="">All Roles</option>
              {(analytics.roles || []).map((role: string) => (
                <option key={role} value={role}>{role}</option>
              ))}
            </select>
            <select
              value={statusFilter}
              onChange={(e) => {
                setStatusFilter(e.target.value);
                setPage(1);
              }}
              className="rounded-lg border border-gray-300 dark:border-gray-600 bg-transparent px-3 py-2 text-sm text-gray-700 dark:text-gray-200 focus:border-indigo-300 dark:focus:border-indigo-500/50 focus:outline-none"
            >
              <option value="">All Status</option>
              {(analytics.statuses || []).map((status: string) => (
                <option key={status} value={status}>{status}</option>
              ))}
            </select>
          </div>
        </div>

        {/* Table */}
        <div className="flex min-h-[calc(100vh-220px)] flex-1 flex-col overflow-hidden rounded-2xl border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-900 shadow-sm">
          <div className="flex-1 overflow-x-auto overflow-y-auto">
            <table className="w-full min-w-[820px] text-sm">
              <thead className="sticky top-0 z-10">
                <tr className="border-b border-gray-200 dark:border-gray-700 bg-gray-50/95 dark:bg-gray-800/95 text-left text-[11px] font-semibold uppercase tracking-wider text-gray-500 dark:text-gray-400 backdrop-blur">
                  <th className="px-4 py-3">User</th>
                  <th className="px-4 py-3">Role</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3">Joined</th>
                  <th className="px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100 dark:divide-gray-800">
                {loading ? (
                  Array.from({ length: 6 }).map((_, i) => (
                    <tr key={i}>
                      <td colSpan={5} className="px-4 py-5">
                        <div className="h-4 w-full animate-pulse rounded bg-gray-100 dark:bg-gray-800" />
                      </td>
                    </tr>
                  ))
                ) : loadError ? (
                  <tr>
                    <td colSpan={5} className="px-4 py-16 text-center text-sm text-rose-600 dark:text-rose-400">
                      User data could not be loaded. Use the retry action above.
                    </td>
                  </tr>
                ) : users.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="px-4 py-16 text-center">
                      <Users className="mx-auto mb-3 text-gray-300" size={40} />
                      <p className="font-medium text-gray-600 dark:text-gray-300">No users found</p>
                    </td>
                  </tr>
                ) : (
                  users.map((user) => {
                    const id = user.id || user._id;
                    const isProtected = user.role === "admin";
                    const status = user.status || "active";

                    return (
                      <tr key={id} className="transition-colors hover:bg-indigo-50/40 dark:hover:bg-indigo-500/10">
                        <td className="px-4 py-3">
                          <div className="flex items-center gap-3">
                            <div className="relative flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-indigo-400 to-indigo-600 text-xs font-bold text-white">
                              {(user.name || "?")[0]}
                              {isProtected && (
                                <span className="absolute -bottom-0.5 -right-0.5 flex h-4 w-4 items-center justify-center rounded-full bg-amber-500 ring-2 ring-white">
                                  <Lock size={9} className="text-white" />
                                </span>
                              )}
                            </div>
                            <div className="min-w-0">
                              <p className="truncate font-medium text-gray-800 dark:text-gray-100">{user.name}</p>
                              <p className="truncate text-xs text-gray-500 dark:text-gray-400">{user.email}</p>
                            </div>
                          </div>
                        </td>
                        <td className="px-4 py-3">
                          <span
                            className={`inline-flex px-2.5 py-1 rounded-full text-xs font-medium capitalize ${
                              user.role === "admin"
                                ? "bg-purple-100 dark:bg-purple-500/20 text-purple-700 dark:text-purple-300"
                                : user.role === "seller"
                                ? "bg-blue-100 dark:bg-blue-500/20 text-blue-700 dark:text-blue-300"
                                : "bg-emerald-100 dark:bg-emerald-500/20 text-emerald-700 dark:text-emerald-300"
                            }`}
                          >
                            {user.role}
                          </span>
                          {user.role === "seller" && (
                            <p className="mt-1 text-xs capitalize text-gray-500 dark:text-gray-400">{user.seller_type || "seller type not set"}</p>
                          )}
                        </td>
                        <td className="px-4 py-3">
                          <StatusBadge status={status} />
                        </td>
                        <td className="px-4 py-3 text-xs text-gray-500 dark:text-gray-400">
                          {user.created_at || user.createdAt
                            ? new Date(user.created_at || user.createdAt).toLocaleDateString()
                            : "—"}
                        </td>
                        <td className="px-4 py-3">
                          <div className="flex items-center justify-end gap-1">
                            <button
                              onClick={() => setViewUserId(id)}
                              className="rounded-lg p-1.5 text-gray-500 dark:text-gray-400 hover:bg-gray-100 dark:hover:bg-gray-800 hover:text-gray-700 dark:hover:text-white"
                              title="View"
                            >
                              <Eye size={16} />
                            </button>

                            {!isProtected && canManageUsers && (
                              <div className="group relative">
                                <button className="rounded-lg p-1.5 text-gray-500 dark:text-gray-400 hover:bg-gray-100 dark:hover:bg-gray-800 hover:text-gray-700 dark:hover:text-white">
                                  <MoreVertical size={16} />
                                </button>
                                <div className="invisible absolute right-0 top-full z-20 mt-1 w-48 origin-top-right scale-95 rounded-lg border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-900 py-1 opacity-0 shadow-lg transition-all duration-150 group-hover:visible group-hover:scale-100 group-hover:opacity-100">
                                  {isAdmin && <button
                                    onClick={() => setManagePermsUser(user)}
                                    className="flex w-full items-center gap-2 px-3 py-1.5 text-left text-xs text-gray-700 dark:text-gray-200 hover:bg-gray-50 dark:hover:bg-gray-800"
                                  >
                                    <Settings size={14} /> Manage Permissions
                                  </button>}
                                  {isAdmin && <button
                                    onClick={() => setManageAccountUser(user)}
                                    className="flex w-full items-center gap-2 px-3 py-1.5 text-left text-xs text-gray-700 dark:text-gray-200 hover:bg-gray-50 dark:hover:bg-gray-800"
                                  >
                                    <Edit3 size={14} /> Manage Role & Seller Type
                                  </button>}
                                  {status !== "active" ? (
                                    <button
                                      onClick={() => handleStatusChange(id, "active")}
                                      className="flex w-full items-center gap-2 px-3 py-1.5 text-left text-xs text-gray-700 dark:text-gray-200 hover:bg-gray-50 dark:hover:bg-gray-800"
                                    >
                                      <CheckCircle2 size={14} /> Activate
                                    </button>
                                  ) : (
                                    <button
                                      onClick={() => handleStatusChange(id, "blocked")}
                                      className="flex w-full items-center gap-2 px-3 py-1.5 text-left text-xs text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-500/10"
                                    >
                                      <Ban size={14} /> Block
                                    </button>
                                  )}
                                </div>
                              </div>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>

          {totalPages > 1 && (
            <div className="flex items-center justify-between border-t border-gray-200 dark:border-gray-700 px-4 py-3">
              <p className="text-xs text-gray-500 dark:text-gray-400">
                Page {page} of {totalPages}
              </p>
              <div className="flex gap-1">
                <button
                  disabled={page <= 1}
                  onClick={() => setPage((p) => p - 1)}
                  className="rounded-lg border border-gray-300 dark:border-gray-600 p-1.5 text-gray-600 dark:text-gray-300 hover:bg-gray-50 dark:hover:bg-gray-800 disabled:opacity-40"
                >
                  <ChevronLeft size={16} />
                </button>
                <button
                  disabled={page >= totalPages}
                  onClick={() => setPage((p) => p + 1)}
                  className="rounded-lg border border-gray-300 dark:border-gray-600 p-1.5 text-gray-600 dark:text-gray-300 hover:bg-gray-50 dark:hover:bg-gray-800 disabled:opacity-40"
                >
                  <ChevronRight size={16} />
                </button>
              </div>
            </div>
          )}
        </div>
      </div>

      <UserProfileDrawer
        userId={viewUserId}
        open={Boolean(viewUserId)}
        onClose={() => setViewUserId(null)}
      />

      <ManageRolePermissionsModal open={manageRolePerms} onClose={() => setManageRolePerms(false)} />
      <ManagePermissionsModal
        open={Boolean(managePermsUser)}
        onClose={() => setManagePermsUser(null)}
        user={isAdmin ? managePermsUser : null}
        onSuccess={fetchUsers}
      />
      <ManageAccountModal
        open={Boolean(manageAccountUser)}
        onClose={() => setManageAccountUser(null)}
        user={isAdmin ? manageAccountUser : null}
        onSuccess={fetchUsers}
      />
    </div>
  );
}
