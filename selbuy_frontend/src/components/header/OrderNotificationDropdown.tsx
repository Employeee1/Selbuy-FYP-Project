import { useCallback, useEffect, useState } from "react";
import { Bell, Check, CheckCheck } from "lucide-react";
import { Link } from "react-router-dom";
import { API_BASE } from "../../lib/api";
import { connectRealtime } from "../../lib/realtime";

type Notification = { id: string; title: string; message: string; notification_type: string; related_order_id?: string | null; is_read: boolean; created_at: string };

export default function OrderNotificationDropdown() {
  const [open, setOpen] = useState(false);
  const [items, setItems] = useState<Notification[]>([]);
  const [unread, setUnread] = useState(0);
  const [error, setError] = useState("");
  const token = () => localStorage.getItem("token") || "";
  const load = useCallback(async () => {
    const auth = token();
    if (!auth) { setItems([]); setUnread(0); return; }
    try {
      const response = await fetch(`${API_BASE}/notifications?limit=30`, { headers: { Authorization: `Bearer ${auth}` } });
      const result = await response.json();
      if (!response.ok || !result.success) throw new Error(result.message || "Unable to load notifications");
      setItems(result.data || []); setUnread(Number(result.unread_count) || 0); setError("");
    } catch (loadError) { setError(loadError instanceof Error ? loadError.message : "Unable to load notifications"); }
  }, []);
  useEffect(() => {
    void load();
    const disconnect = connectRealtime((event) => { if (["notifications", "orders", "order_items"].includes(event.type)) void load(); });
    const refresh = () => void load(); window.addEventListener("focus", refresh);
    return () => { disconnect(); window.removeEventListener("focus", refresh); };
  }, [load]);

  const markRead = async (ids: string[]) => {
    try {
      const response = await fetch(`${API_BASE}/notifications/read`, { method: "PATCH", headers: { "Content-Type": "application/json", Authorization: `Bearer ${token()}` }, body: JSON.stringify({ ids }) });
      const result = await response.json(); if (!response.ok || !result.success) throw new Error(result.message || "Unable to mark as read");
      setItems((current) => current.map((item) => ids.includes(item.id) ? { ...item, is_read: true } : item));
      setUnread((count) => Math.max(0, count - items.filter((item) => ids.includes(item.id) && !item.is_read).length));
    } catch (readError) { setError(readError instanceof Error ? readError.message : "Unable to update notification"); }
  };
  const markAllRead = async () => {
    try {
      const response = await fetch(`${API_BASE}/notifications/read-all`, { method: "PATCH", headers: { Authorization: `Bearer ${token()}` } });
      const result = await response.json(); if (!response.ok || !result.success) throw new Error(result.message || "Unable to mark as read");
      setItems((current) => current.map((item) => ({ ...item, is_read: true }))); setUnread(0);
    } catch (readError) { setError(readError instanceof Error ? readError.message : "Unable to update notification"); }
  };
  let role = "buyer";
  try { role = JSON.parse(localStorage.getItem("user") || "{}").role || role; } catch { /* signed out */ }
  const orderPath = role === "seller" ? "/seller/orders" : role === "admin" ? "/admin/orders" : "/buyer/orders";

  return <div className="relative">
    <button type="button" aria-label={`Notifications${unread ? `, ${unread} unread` : ""}`} aria-expanded={open} onClick={() => { setOpen((value) => !value); void load(); }} className="relative flex h-11 w-11 items-center justify-center rounded-full border border-gray-200 bg-white text-gray-600 transition hover:bg-gray-100 dark:border-gray-800 dark:bg-gray-900 dark:text-gray-300"><Bell size={19} />{unread > 0 && <span className="absolute -right-1 -top-1 min-w-5 rounded-full bg-rose-500 px-1 text-[10px] font-bold leading-5 text-white">{unread > 99 ? "99+" : unread}</span>}</button>
    {open && <div className="absolute right-0 z-50 mt-3 flex max-h-[min(80vh,520px)] w-[min(92vw,380px)] flex-col overflow-hidden rounded-2xl border border-gray-200 bg-white shadow-2xl dark:border-gray-700 dark:bg-gray-900">
      <div className="flex items-center justify-between border-b border-gray-100 px-4 py-3 dark:border-gray-800"><div><h2 className="text-sm font-bold text-gray-900 dark:text-white">Notifications</h2><p className="text-xs text-gray-500">{unread} unread</p></div><button type="button" disabled={!unread} onClick={() => void markAllRead()} className="inline-flex items-center gap-1 text-xs font-semibold text-cyan-700 disabled:opacity-40 dark:text-cyan-300"><CheckCheck size={14} />Mark all read</button></div>
      {error && <p role="alert" className="px-4 py-2 text-xs text-rose-600">{error}</p>}
      <div className="overflow-y-auto">{!items.length ? <p className="px-5 py-10 text-center text-sm text-gray-500">No notifications yet.</p> : items.map((item) => <div key={item.id} className={`border-b border-gray-100 px-4 py-3 last:border-0 dark:border-gray-800 ${item.is_read ? "" : "bg-cyan-50/60 dark:bg-cyan-950/20"}`}><div className="flex items-start gap-3"><span className={`mt-1.5 h-2 w-2 shrink-0 rounded-full ${item.is_read ? "bg-gray-300" : "bg-cyan-500"}`} /><div className="min-w-0 flex-1"><p className="text-sm font-semibold text-gray-900 dark:text-white">{item.title}</p><p className="mt-0.5 text-xs leading-5 text-gray-600 dark:text-gray-300">{item.message}</p><p className="mt-1 text-[10px] text-gray-400">{new Date(item.created_at).toLocaleString()}</p>{item.related_order_id && <Link onClick={() => setOpen(false)} to={orderPath} className="mt-2 inline-block text-xs font-semibold text-cyan-700 dark:text-cyan-300">View order</Link>}</div>{!item.is_read && <button type="button" aria-label="Mark notification as read" onClick={() => void markRead([item.id])} className="rounded-lg p-1.5 text-gray-400 hover:bg-gray-100 hover:text-cyan-700 dark:hover:bg-gray-800"><Check size={15} /></button>}</div></div>)}</div>
    </div>}
  </div>;
}
