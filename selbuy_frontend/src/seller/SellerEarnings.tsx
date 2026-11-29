import { useEffect, useMemo, useState } from "react";
import { Banknote, CheckCircle2, Clock3, Download, MapPin, ReceiptText, User } from "lucide-react";
import { API_BASE } from "../lib/api";
import LoadingState from "../components/common/LoadingState";

type CustomerOrder = {
  id: string;
  orderNumber: string;
  customerName: string;
  customerEmail: string;
  customerPhone: string;
  contactShared?: boolean;
  shippingAddress: string;
  shippingCity: string;
  paymentMethod: string;
  paymentStatus: string;
  status: string;
  amount: number;
  orderDate: string;
  items: Array<{ productName: string; quantity: number; price: number }>;
};

type EarningsData = {
  grossSales: number;
  deliveredSales: number;
  availableBalance: number;
  pendingBalance: number;
  totalOrders: number;
  deliveredOrders: number;
  customerOrders: CustomerOrder[];
};

const money = (value: number) =>
  new Intl.NumberFormat("en-PK", { style: "currency", currency: "PKR", maximumFractionDigits: 0 }).format(value || 0);

export default function SellerEarnings() {
  const [data, setData] = useState<EarningsData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [search, setSearch] = useState("");

  useEffect(() => {
    let active = true;
    const load = async () => {
      try {
        const token = localStorage.getItem("token") || "";
        const response = await fetch(`${API_BASE}/seller/orders/earnings`, { headers: { Authorization: `Bearer ${token}` } });
        const result = await response.json();
        if (!response.ok || !result.success) throw new Error(result.message || "Unable to load earnings");
        if (active) setData(result.data);
      } catch (loadError) {
        if (active) setError(loadError instanceof Error ? loadError.message : "Unable to load earnings");
      } finally {
        if (active) setLoading(false);
      }
    };
    void load();
    return () => { active = false; };
  }, []);

  const filtered = useMemo(() => {
    const orders = data?.customerOrders || [];
    const query = search.trim().toLowerCase();
    if (!query) return orders;
    return orders.filter((order) =>
      [order.orderNumber, order.customerName, order.customerEmail, order.customerPhone, order.shippingAddress]
        .join(" ")
        .toLowerCase()
        .includes(query)
    );
  }, [data, search]);

  const exportCsv = () => {
    if (!data) return;
    const rows = [
      ["Order", "Buyer", "Email", "Phone", "Address", "City", "Payment", "Payment Status", "Order Status", "Amount"],
      ...filtered.map((order) => [
        order.orderNumber,
        order.customerName,
        order.customerEmail,
        order.customerPhone,
        order.shippingAddress,
        order.shippingCity,
        order.paymentMethod,
        order.paymentStatus,
        order.status,
        String(order.amount),
      ]),
    ];
    const csv = rows.map((row) => row.map((cell) => `"${String(cell || "").replace(/"/g, '""')}"`).join(",")).join("\n");
    const url = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = "selbuy-seller-orders.csv";
    anchor.click();
    URL.revokeObjectURL(url);
  };

  if (loading) return <LoadingState variant="table" rows={5} label="Loading your earnings…" className="mx-auto max-w-7xl" />;

  return (
    <main className="mx-auto max-w-7xl space-y-6 p-4 sm:p-6 lg:p-8">
      <header className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <div className="mb-2 flex items-center gap-2 text-xs font-bold uppercase tracking-[0.16em] text-emerald-600 dark:text-emerald-400"><Banknote size={15} /> Seller earnings</div>
          <h1 className="text-3xl font-bold tracking-tight text-slate-900 dark:text-white">Earnings & buyer reports</h1>
          <p className="mt-1 text-sm text-slate-500 dark:text-gray-400">Completed revenue and complete buyer/order information for fulfillment.</p>
        </div>
        <button type="button" onClick={exportCsv} disabled={!data} className="inline-flex items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-sm font-semibold text-slate-700 shadow-sm hover:bg-slate-50 dark:hover:bg-gray-800 disabled:opacity-50 dark:border-white/10 dark:bg-gray-900 dark:text-white">
          <Download size={16} /> Export CSV
        </button>
      </header>

      {error && <p role="alert" className="rounded-xl border border-rose-200 dark:border-rose-500/30 bg-rose-50 dark:bg-rose-500/10 px-4 py-3 text-sm text-rose-700 dark:text-rose-300">{error}</p>}

      {data && (
        <>
          <section className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            {[
              { label: "Available balance", value: money(data.availableBalance), icon: CheckCircle2, tone: "bg-emerald-50 dark:bg-emerald-500/10 text-emerald-600 dark:text-emerald-400" },
              { label: "Pending balance", value: money(data.pendingBalance), icon: Clock3, tone: "bg-amber-50 dark:bg-amber-500/10 text-amber-600 dark:text-amber-400" },
              { label: "Gross sales", value: money(data.grossSales), icon: ReceiptText, tone: "bg-indigo-50 dark:bg-indigo-500/10 text-indigo-600 dark:text-indigo-400" },
              { label: "Delivered sales", value: money(data.deliveredSales), icon: Banknote, tone: "bg-violet-50 dark:bg-violet-500/10 text-violet-600 dark:text-violet-400" },
            ].map((card) => {
              const Icon = card.icon;
              return (
                <article key={card.label} className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm dark:border-white/10 dark:bg-gray-900">
                  <div className={`mb-4 grid h-10 w-10 place-items-center rounded-xl ${card.tone}`}><Icon size={19} /></div>
                  <p className="text-xs font-semibold uppercase tracking-wide text-slate-400 dark:text-gray-500">{card.label}</p>
                  <p className="mt-2 text-2xl font-bold text-slate-900 dark:text-white">{card.value}</p>
                </article>
              );
            })}
          </section>

          <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm dark:border-white/10 dark:bg-gray-900">
            <div className="flex flex-col gap-3 border-b border-slate-100 p-4 sm:flex-row sm:items-center sm:justify-between dark:border-white/5">
              <div>
                <h2 className="font-bold text-slate-900 dark:text-white">Buyer & payment report</h2>
                <p className="mt-1 text-xs text-slate-400 dark:text-gray-500">{filtered.length} of {data.customerOrders.length} orders</p>
              </div>
              <input
                value={search}
                onChange={(event) => setSearch(event.target.value)}
                placeholder="Search buyer, order or address..."
                className="h-10 w-full rounded-xl border border-slate-200 px-3 text-sm outline-none focus:border-indigo-400 focus:ring-4 focus:ring-indigo-100 dark:focus:ring-indigo-500/30 sm:w-72 dark:border-white/10 dark:bg-gray-800"
              />
            </div>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[920px] text-left text-sm">
                <thead className="bg-slate-50 text-[11px] uppercase tracking-wide text-slate-400 dark:text-gray-500 dark:bg-white/[0.03]">
                  <tr>
                    <th className="px-4 py-3">Order</th>
                    <th className="px-4 py-3">Buyer</th>
                    <th className="px-4 py-3">Delivery address</th>
                    <th className="px-4 py-3">Payment</th>
                    <th className="px-4 py-3">Status</th>
                    <th className="px-4 py-3 text-right">Amount</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-white/5">
                  {filtered.map((order) => (
                    <tr key={order.id} className="align-top">
                      <td className="px-4 py-4">
                        <p className="font-bold text-slate-800 dark:text-slate-100">{order.orderNumber}</p>
                        <p className="mt-1 text-xs text-slate-400 dark:text-gray-500">{order.orderDate ? new Date(order.orderDate).toLocaleDateString("en-PK") : "—"}</p>
                      </td>
                      <td className="px-4 py-4">
                        <p className="flex items-center gap-1.5 font-semibold text-slate-800 dark:text-slate-100"><User size={13} /> {order.customerName}</p>
                        <p className="mt-1 text-xs text-slate-500 dark:text-gray-400">{order.customerEmail}</p>
                        <p className="text-xs text-slate-500 dark:text-gray-400">{order.contactShared === false ? "Shared after you confirm" : order.customerPhone || "Phone not provided"}</p>
                      </td>
                      <td className="px-4 py-4">
                        <p className="flex max-w-[220px] items-start gap-1.5 text-xs leading-5 text-slate-600 dark:text-slate-300"><MapPin size={13} className="mt-0.5 shrink-0" /> {order.shippingAddress || "Address not provided"}</p>
                      </td>
                      <td className="px-4 py-4">
                        <p className="text-xs font-semibold text-slate-700 dark:text-slate-200">{order.paymentMethod === "bank_transfer" ? "Bank transfer" : "Cash on delivery"}</p>
                        <p className="mt-1 text-xs text-slate-400 dark:text-gray-500">{order.paymentStatus}</p>
                      </td>
                      <td className="px-4 py-4"><span className="rounded-full bg-slate-100 px-2.5 py-1 text-xs font-semibold text-slate-600 dark:bg-white/5 dark:text-slate-300">{order.status}</span></td>
                      <td className="px-4 py-4 text-right font-bold text-slate-800 dark:text-slate-100">{money(order.amount)}</td>
                    </tr>
                  ))}
                  {filtered.length === 0 && (
                    <tr><td colSpan={6} className="px-4 py-12 text-center text-sm text-slate-400 dark:text-gray-500">No matching buyer orders.</td></tr>
                  )}
                </tbody>
              </table>
            </div>
          </section>
        </>
      )}
    </main>
  );
}
