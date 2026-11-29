import { useState, type ReactNode } from "react";
import { Link } from "react-router";
import { AlertTriangle, ArrowRight, CheckCircle2, ChevronLeft, ChevronRight, ImageOff, Inbox, RefreshCw, X } from "lucide-react";
import { API_BASE } from "../lib/api";

/* ============================================================
   Shared building blocks for the admin panel, so every admin
   page looks and behaves the same.
   ============================================================ */

export const card =
  "rounded-2xl border border-gray-200/70 bg-white shadow-[0_1px_2px_rgba(16,24,40,0.04)] dark:border-white/[0.06] dark:bg-gray-900";

export function authHeaders(json = false): HeadersInit {
  const token = localStorage.getItem("token") || "";
  return { ...(json ? { "Content-Type": "application/json" } : {}), Authorization: `Bearer ${token}` };
}

/** fetch an admin API path and return `result` (throws with the server's message on failure) */
export async function adminFetch<T = unknown>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(`${API_BASE}${path}`, { ...init, headers: { ...authHeaders(Boolean(init?.body)), ...(init?.headers || {}) } });
  const result = await response.json().catch(() => ({}));
  if (!response.ok || !result.success) throw new Error(result.message || "Request failed");
  return result as T;
}

export const pkr = (n: unknown) => `Rs. ${Math.round(Number(n) || 0).toLocaleString("en-PK")}`;

export function compactPkr(n: number) {
  if (n >= 1_000_000) return `Rs. ${(n / 1_000_000).toFixed(1)}M`;
  if (n >= 10_000) return `Rs. ${Math.round(n / 1_000)}k`;
  return pkr(n);
}

export function fmtDate(iso?: unknown, withTime = false) {
  if (!iso) return "—";
  const d = new Date(String(iso));
  if (Number.isNaN(d.getTime())) return "—";
  return d.toLocaleDateString("en-GB", {
    day: "numeric",
    month: "short",
    year: "numeric",
    ...(withTime ? { hour: "2-digit", minute: "2-digit" } : {}),
  });
}

export function timeAgo(iso?: unknown) {
  if (!iso) return "—";
  const mins = Math.floor((Date.now() - new Date(String(iso)).getTime()) / 60000);
  if (mins < 1) return "just now";
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h ago`;
  const days = Math.floor(hrs / 24);
  if (days < 30) return `${days}d ago`;
  return fmtDate(iso);
}

export const shortId = (id?: unknown) => `#${String(id || "").slice(0, 8).toUpperCase()}`;

export const titleCase = (s: unknown) =>
  String(s || "")
    .replace(/_/g, " ")
    .replace(/\b\w/g, (c) => c.toUpperCase());

/* ---------- status badge ---------- */
const TONES = {
  green: "bg-emerald-50 text-emerald-700 ring-emerald-600/15 dark:bg-emerald-500/10 dark:text-emerald-400",
  amber: "bg-amber-50 text-amber-700 ring-amber-600/15 dark:bg-amber-500/10 dark:text-amber-400",
  sky: "bg-sky-50 text-sky-700 ring-sky-600/15 dark:bg-sky-500/10 dark:text-sky-400",
  violet: "bg-violet-50 text-violet-700 ring-violet-600/15 dark:bg-violet-500/10 dark:text-violet-400",
  rose: "bg-rose-50 text-rose-700 ring-rose-600/15 dark:bg-rose-500/10 dark:text-rose-400",
  gray: "bg-gray-100 text-gray-600 ring-gray-500/10 dark:bg-white/[0.06] dark:text-gray-300",
} as const;
const DOTS: Record<keyof typeof TONES, string> = {
  green: "bg-emerald-500",
  amber: "bg-amber-500",
  sky: "bg-sky-500",
  violet: "bg-violet-500",
  rose: "bg-rose-500",
  gray: "bg-gray-400",
};

export function statusTone(status: unknown): keyof typeof TONES {
  const s = String(status || "").toLowerCase();
  if (["active", "approved", "delivered", "completed", "paid"].includes(s)) return "green";
  if (["pending", "awaiting_manual_confirmation", "reviewing"].includes(s)) return "amber";
  if (["confirmed", "processing"].includes(s)) return "sky";
  if (["shipped"].includes(s)) return "violet";
  if (["rejected", "cancelled", "canceled", "returned", "failed", "removed", "refunded", "suspended", "banned"].includes(s)) return "rose";
  return "gray";
}

export function StatusBadge({ status, label }: { status: unknown; label?: string }) {
  const tone = statusTone(status);
  const text = label || (String(status).toLowerCase() === "awaiting_manual_confirmation" ? "Awaiting confirmation" : titleCase(status) || "—");
  return (
    <span className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-full px-2.5 py-1 text-xs font-semibold ring-1 ring-inset ${TONES[tone]}`}>
      <span className={`h-1.5 w-1.5 rounded-full ${DOTS[tone]}`} />
      {text}
    </span>
  );
}

/* ---------- layout pieces ---------- */
export function PageHeader({
  title,
  description,
  actions,
}: {
  title: string;
  description?: string;
  actions?: ReactNode;
}) {
  return (
    <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
      <div>
        <h1 className="text-[26px] font-bold tracking-tight text-gray-900 dark:text-white">{title}</h1>
        {description && <p className="mt-1 text-sm text-gray-500 dark:text-gray-400">{description}</p>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </div>
  );
}

export function RefreshButton({ onClick, busy }: { onClick: () => void; busy?: boolean }) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={busy}
      className="inline-flex h-10 items-center gap-2 rounded-xl border border-gray-200 bg-white px-3.5 text-sm font-semibold text-gray-700 transition hover:border-gray-300 disabled:opacity-60 dark:border-white/10 dark:bg-gray-900 dark:text-gray-200"
    >
      <RefreshCw size={15} className={busy ? "animate-spin" : ""} /> Refresh
    </button>
  );
}

export function SectionHead({ title, sub, action }: { title: string; sub?: string; action?: ReactNode }) {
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

export function ViewAll({ to, label = "View all" }: { to: string; label?: string }) {
  return (
    <Link
      to={to}
      className="inline-flex shrink-0 items-center gap-1 rounded-lg px-2 py-1 text-xs font-semibold text-indigo-600 transition hover:bg-indigo-50 dark:text-indigo-400 dark:hover:bg-indigo-500/10"
    >
      {label} <ArrowRight size={13} />
    </Link>
  );
}

export function KpiCard({
  label,
  value,
  Icon,
  tone,
  foot,
  to,
}: {
  label: string;
  value: string;
  Icon: typeof Inbox;
  tone: string;
  foot?: ReactNode;
  to?: string;
}) {
  const body = (
    <>
      <div className="flex items-start justify-between gap-3">
        <p className="text-[12px] font-semibold uppercase tracking-wider text-gray-500 dark:text-gray-400">{label}</p>
        <span className={`grid h-10 w-10 shrink-0 place-items-center rounded-xl ${tone}`}>
          <Icon size={19} />
        </span>
      </div>
      <p className="mt-2 truncate text-[26px] font-bold leading-tight tracking-tight text-gray-900 tabular-nums dark:text-white">{value}</p>
      {foot && <div className="mt-2 truncate text-xs text-gray-400">{foot}</div>}
    </>
  );
  const cls = `${card} block p-5 transition hover:-translate-y-0.5 hover:shadow-lg hover:shadow-gray-200/60 dark:hover:shadow-black/30`;
  return to ? (
    <Link to={to} className={cls}>
      {body}
    </Link>
  ) : (
    <div className={cls}>{body}</div>
  );
}

export function Notice({ kind, children, onClose }: { kind: "error" | "success"; children: ReactNode; onClose?: () => void }) {
  const err = kind === "error";
  return (
    <div
      role={err ? "alert" : "status"}
      className={`flex items-center justify-between gap-3 rounded-xl border px-4 py-3 text-sm ${
        err
          ? "border-rose-200 bg-rose-50 text-rose-700 dark:border-rose-500/20 dark:bg-rose-500/10 dark:text-rose-300"
          : "border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-500/20 dark:bg-emerald-500/10 dark:text-emerald-300"
      }`}
    >
      <span className="flex items-center gap-2">
        {err ? <AlertTriangle size={16} /> : <CheckCircle2 size={16} />}
        {children}
      </span>
      {onClose && (
        <button onClick={onClose} aria-label="Dismiss" className="opacity-60 hover:opacity-100">
          <X size={15} />
        </button>
      )}
    </div>
  );
}

export function EmptyState({ title, text, Icon = Inbox }: { title: string; text?: string; Icon?: typeof Inbox }) {
  return (
    <div className="py-14 text-center">
      <Icon className="mx-auto text-gray-300" size={30} />
      <p className="mt-2 text-sm font-medium text-gray-600 dark:text-gray-300">{title}</p>
      {text && <p className="text-xs text-gray-400">{text}</p>}
    </div>
  );
}

export function TableSkeleton({ rows = 6 }: { rows?: number }) {
  return (
    <div className="divide-y divide-gray-100 dark:divide-white/[0.05]">
      {Array.from({ length: rows }, (_, i) => (
        <div key={i} className="flex items-center gap-4 px-5 py-4">
          <div className="h-10 w-10 animate-pulse rounded-lg bg-gray-100 dark:bg-white/[0.06]" />
          <div className="flex-1 space-y-2">
            <div className="h-3 w-1/3 animate-pulse rounded bg-gray-100 dark:bg-white/[0.06]" />
            <div className="h-3 w-1/5 animate-pulse rounded bg-gray-100 dark:bg-white/[0.06]" />
          </div>
          <div className="h-6 w-20 animate-pulse rounded-full bg-gray-100 dark:bg-white/[0.06]" />
        </div>
      ))}
    </div>
  );
}

export function Thumb({ src, alt, size = "h-10 w-10" }: { src?: unknown; alt: string; size?: string }) {
  const [failed, setFailed] = useState(false);
  const url = typeof src === "string" ? src : "";
  if (!url || failed)
    return (
      <span className={`${size} grid shrink-0 place-items-center rounded-lg bg-gray-100 text-gray-400 dark:bg-white/[0.06]`}>
        <ImageOff size={15} />
      </span>
    );
  return <img src={url} alt={alt} loading="lazy" onError={() => setFailed(true)} className={`${size} shrink-0 rounded-lg border border-gray-100 object-cover dark:border-white/10`} />;
}

/** horizontal tab filter with counts */
export function Tabs<T extends string>({
  tabs,
  value,
  onChange,
}: {
  tabs: { value: T; label: string; count?: number }[];
  value: T;
  onChange: (v: T) => void;
}) {
  return (
    <div className="flex gap-1 overflow-x-auto overflow-y-hidden border-b border-gray-100 px-3 dark:border-white/[0.06]" role="tablist">
      {tabs.map((t) => {
        const active = t.value === value;
        return (
          <button
            key={t.value}
            role="tab"
            aria-selected={active}
            onClick={() => onChange(t.value)}
            className={`relative flex shrink-0 items-center gap-2 px-3 py-3 text-sm font-semibold transition ${
              active ? "text-indigo-600 dark:text-indigo-400" : "text-gray-500 hover:text-gray-800 dark:hover:text-gray-200"
            }`}
          >
            {t.label}
            {t.count !== undefined && (
              <span
                className={`rounded-full px-1.5 py-0.5 text-[10px] font-bold ${
                  active ? "bg-indigo-50 text-indigo-600 dark:bg-indigo-500/15 dark:text-indigo-300" : "bg-gray-100 text-gray-500 dark:bg-white/[0.06]"
                }`}
              >
                {t.count}
              </span>
            )}
            {active && <span className="absolute inset-x-2 -bottom-px h-0.5 rounded-full bg-indigo-600 dark:bg-indigo-400" />}
          </button>
        );
      })}
    </div>
  );
}

export function Pagination({
  page,
  pageSize,
  total,
  onPage,
}: {
  page: number;
  pageSize: number;
  total: number;
  onPage: (p: number) => void;
}) {
  const pages = Math.max(1, Math.ceil(total / pageSize));
  if (total <= pageSize) return null;
  const from = (page - 1) * pageSize + 1;
  const to = Math.min(total, page * pageSize);
  const btn =
    "grid h-8 w-8 place-items-center rounded-lg border border-gray-200 text-gray-600 transition hover:bg-gray-50 disabled:cursor-not-allowed disabled:opacity-40 dark:border-white/10 dark:text-gray-300 dark:hover:bg-white/5";
  return (
    <div className="flex items-center justify-between border-t border-gray-100 px-5 py-3 text-xs text-gray-500 dark:border-white/[0.06]">
      <span>
        Showing <b className="text-gray-700 dark:text-gray-200">{from}–{to}</b> of <b className="text-gray-700 dark:text-gray-200">{total.toLocaleString()}</b>
      </span>
      <div className="flex items-center gap-1.5">
        <button className={btn} disabled={page <= 1} onClick={() => onPage(page - 1)} aria-label="Previous page">
          <ChevronLeft size={15} />
        </button>
        <span className="px-2 font-semibold text-gray-700 dark:text-gray-200">
          {page} / {pages}
        </span>
        <button className={btn} disabled={page >= pages} onClick={() => onPage(page + 1)} aria-label="Next page">
          <ChevronRight size={15} />
        </button>
      </div>
    </div>
  );
}

export const inputCls =
  "h-10 w-full rounded-xl border border-gray-200 bg-gray-50 px-3 text-sm text-gray-800 outline-none transition placeholder:text-gray-400 focus:border-indigo-300 focus:bg-white focus:ring-4 focus:ring-indigo-500/10 dark:border-white/10 dark:bg-white/[0.04] dark:text-gray-100";

export const btnPrimary =
  "inline-flex items-center justify-center gap-1.5 rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-indigo-700 disabled:opacity-50";
export const btnSecondary =
  "inline-flex items-center justify-center gap-1.5 rounded-lg border border-gray-200 bg-white px-3 py-1.5 text-xs font-semibold text-gray-700 transition hover:bg-gray-50 disabled:opacity-50 dark:border-white/10 dark:bg-transparent dark:text-gray-200 dark:hover:bg-white/5";
export const btnDanger =
  "inline-flex items-center justify-center gap-1.5 rounded-lg border border-rose-200 bg-white px-3 py-1.5 text-xs font-semibold text-rose-600 transition hover:bg-rose-50 disabled:opacity-50 dark:border-rose-500/30 dark:bg-transparent dark:hover:bg-rose-500/10";
