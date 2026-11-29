import {
  useCallback,
  useEffect,
  useState,
  useMemo,
  DragEvent,
} from "react";
import { API_BASE } from "../lib/api";
import LoadingState, { Spinner } from "../components/common/LoadingState";


/* ============================================================================
   TYPES
   ============================================================================ */

type BidStatus =
  | "New Bids"
  | "Reviewing"
  | "Accepted"
  | "Rejected"
  | "Expired";

interface Bid {
  id: string;
  bidNumber: string;
  productId: string;
  productName: string;
  productImage: string;
  askingPrice: number;
  bidAmount: number;
  highestBid: number;
  bidderId: string;
  bidderName: string;
  bidderEmail: string;
  status: BidStatus;
  bidDate: string;
  auctionEnd: string;
  remainingTime: string;
  previousBids: { amount: number; bidder: string; date: string }[];
  notes?: string;
}

interface Filters {
  search: string;
  status: string;
  minBid: string;
  maxBid: string;
  product: string;
}

/* ============================================================================
   CONSTANTS
   ============================================================================ */

const STATUSES: { id: BidStatus; title: string; dot: string; color: string }[] = [
  { id: "New Bids", title: "New Bids", dot: "bg-blue-500", color: "border-blue-200 dark:border-blue-500/30 bg-blue-50 dark:bg-blue-500/10" },
  { id: "Reviewing", title: "Reviewing", dot: "bg-amber-500", color: "border-amber-200 dark:border-amber-500/30 bg-amber-50 dark:bg-amber-500/10" },
  { id: "Accepted", title: "Accepted", dot: "bg-emerald-500", color: "border-emerald-200 dark:border-emerald-500/30 bg-emerald-50 dark:bg-emerald-500/10" },
  { id: "Rejected", title: "Rejected", dot: "bg-red-500", color: "border-red-200 dark:border-red-500/30 bg-red-50 dark:bg-red-500/10" },
  { id: "Expired", title: "Expired", dot: "bg-gray-400", color: "border-gray-200 dark:border-gray-700 bg-gray-50 dark:bg-gray-800" },
];

const VALID_TRANSITIONS: Record<BidStatus, BidStatus[]> = {
  "New Bids": ["Reviewing", "Accepted", "Rejected"],
  Reviewing: ["Accepted", "Rejected"],
  Accepted: [],
  Rejected: [],
  Expired: [],
};

/* ============================================================================
   UTILITIES
   ============================================================================ */

let idCounter = 300;
function uid(prefix = "bid") {
  idCounter += 1;
  return `${prefix}-${Date.now()}-${idCounter}`;
}

function formatCurrency(amount: number) {
  return new Intl.NumberFormat("en-PK", {
    style: "currency",
    currency: "PKR",
    maximumFractionDigits: 0,
  }).format(amount);
}

function formatDate(dateStr: string) {
  if (!dateStr) return "—";
  const d = new Date(dateStr);
  if (isNaN(d.getTime())) return dateStr;
  return d.toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

function daysFromNow(n: number) {
  const d = new Date();
  d.setDate(d.getDate() + n);
  return d.toISOString();
}

function getRemainingTime(endIso: string): string {
  const end = new Date(endIso).getTime();
  const now = Date.now();
  if (end <= now) return "Expired";
  const diff = end - now;
  const days = Math.floor(diff / (1000 * 60 * 60 * 24));
  const hours = Math.floor((diff % (1000 * 60 * 60 * 24)) / (1000 * 60 * 60));
  if (days > 0) return `${days}d ${hours}h left`;
  const mins = Math.floor((diff % (1000 * 60 * 60)) / (1000 * 60));
  return `${hours}h ${mins}m left`;
}

/* ============================================================================
   MOCK DATA
   ============================================================================ */

const INITIAL_BIDS: Bid[] = [
  {
    id: "b1",
    bidNumber: "BID-2041",
    productId: "p1",
    productName: "Vintage Leather Jacket",
    productImage: "https://images.unsplash.com/photo-1551028719-00167b16eac5?w=100&h=100&fit=crop",
    askingPrice: 15000,
    bidAmount: 12500,
    highestBid: 12500,
    bidderId: "u1",
    bidderName: "Ali Raza",
    bidderEmail: "ali@example.com",
    status: "New Bids",
    bidDate: daysFromNow(-0.5),
    auctionEnd: daysFromNow(2),
    remainingTime: "2d left",
    previousBids: [
      { amount: 10000, bidder: "Sara K.", date: daysFromNow(-1) },
      { amount: 11500, bidder: "Omar F.", date: daysFromNow(-0.8) },
    ],
  },
  {
    id: "b2",
    bidNumber: "BID-2042",
    productId: "p2",
    productName: "Limited Edition Sneakers",
    productImage: "https://images.unsplash.com/photo-1542291026-7eec264c27ff?w=100&h=100&fit=crop",
    askingPrice: 22000,
    bidAmount: 18500,
    highestBid: 19500,
    bidderId: "u2",
    bidderName: "Zainab Malik",
    bidderEmail: "zainab@example.com",
    status: "Reviewing",
    bidDate: daysFromNow(-1),
    auctionEnd: daysFromNow(1),
    remainingTime: "1d left",
    previousBids: [
      { amount: 16000, bidder: "Hassan A.", date: daysFromNow(-2) },
      { amount: 17500, bidder: "Fatima Z.", date: daysFromNow(-1.5) },
      { amount: 19500, bidder: "Usman M.", date: daysFromNow(-0.3) },
    ],
  },
  {
    id: "b3",
    bidNumber: "BID-2043",
    productId: "p3",
    productName: "Antique Wooden Table",
    productImage: "https://images.unsplash.com/photo-1533090161767-e6ffed986c72?w=100&h=100&fit=crop",
    askingPrice: 35000,
    bidAmount: 32000,
    highestBid: 32000,
    bidderId: "u3",
    bidderName: "Bilal Khan",
    bidderEmail: "bilal@example.com",
    status: "Accepted",
    bidDate: daysFromNow(-3),
    auctionEnd: daysFromNow(-0.5),
    remainingTime: "Ended",
    previousBids: [
      { amount: 28000, bidder: "Ayesha K.", date: daysFromNow(-4) },
      { amount: 30000, bidder: "Sara R.", date: daysFromNow(-3.5) },
    ],
  },
  {
    id: "b4",
    bidNumber: "BID-2044",
    productId: "p4",
    productName: "Designer Handbag",
    productImage: "https://images.unsplash.com/photo-1584917865442-de89df76afd3?w=100&h=100&fit=crop",
    askingPrice: 18000,
    bidAmount: 14000,
    highestBid: 15500,
    bidderId: "u4",
    bidderName: "Hina Shah",
    bidderEmail: "hina@example.com",
    status: "New Bids",
    bidDate: daysFromNow(-0.2),
    auctionEnd: daysFromNow(3),
    remainingTime: "3d left",
    previousBids: [{ amount: 13000, bidder: "Nadia A.", date: daysFromNow(-1) }],
  },
  {
    id: "b5",
    bidNumber: "BID-2045",
    productId: "p5",
    productName: "Collectible Watch",
    productImage: "https://images.unsplash.com/photo-1523275335684-37898b6baf30?w=100&h=100&fit=crop",
    askingPrice: 45000,
    bidAmount: 38000,
    highestBid: 42000,
    bidderId: "u5",
    bidderName: "Farhan Iqbal",
    bidderEmail: "farhan@example.com",
    status: "Rejected",
    bidDate: daysFromNow(-2),
    auctionEnd: daysFromNow(0.5),
    remainingTime: "12h left",
    previousBids: [
      { amount: 35000, bidder: "Imran S.", date: daysFromNow(-3) },
      { amount: 42000, bidder: "Kamran T.", date: daysFromNow(-1) },
    ],
  },
  {
    id: "b6",
    bidNumber: "BID-2046",
    productId: "p6",
    productName: "Art Print Collection",
    productImage: "https://images.unsplash.com/photo-1579783902614-a3fb3927b6a5?w=100&h=100&fit=crop",
    askingPrice: 8000,
    bidAmount: 6500,
    highestBid: 6500,
    bidderId: "u6",
    bidderName: "Mehwish Ali",
    bidderEmail: "mehwish@example.com",
    status: "Expired",
    bidDate: daysFromNow(-5),
    auctionEnd: daysFromNow(-1),
    remainingTime: "Expired",
    previousBids: [],
  },
];

/* ============================================================================
   TOAST
   ============================================================================ */

function Toasts({ toasts }: { toasts: { id: string; message: string }[] }) {
  return (
    <div className="fixed bottom-5 right-5 z-[99999] flex flex-col gap-2">
      {toasts.map((t) => (
        <div
          key={t.id}
          className="rounded-xl bg-gray-900 px-4 py-3 text-sm text-white shadow-xl dark:bg-white dark:text-gray-900"
        >
          {t.message}
        </div>
      ))}
    </div>
  );
}

/* ============================================================================
   BID CARD
   ============================================================================ */

function BidCard({
  bid,
  onOpen,
  onDragStart,
  isSelected,
  onToggleSelect,
}: {
  bid: Bid;
  onOpen: () => void;
  onDragStart: () => void;
  isSelected: boolean;
  onToggleSelect: () => void;
}) {
  const isHighest = bid.bidAmount >= bid.highestBid;
  const remaining = getRemainingTime(bid.auctionEnd);

  return (
    <div
      draggable
      onDragStart={onDragStart}
      onClick={onOpen}
      className={`group cursor-pointer rounded-xl border bg-white p-3 shadow-sm transition-all hover:shadow-md dark:border-gray-700 dark:bg-gray-800 ${
        isSelected ? "ring-2 ring-indigo-500 border-indigo-300" : "border-gray-200 dark:border-gray-700"
      }`}
    >
      {/* Header */}
      <div className="mb-2 flex items-start justify-between gap-2">
        <div className="flex items-center gap-2">
          <input
            type="checkbox"
            checked={isSelected}
            onChange={(e) => {
              e.stopPropagation();
              onToggleSelect();
            }}
            onClick={(e) => e.stopPropagation()}
            className="h-3.5 w-3.5 rounded border-gray-300 dark:border-gray-600 text-indigo-600 dark:text-indigo-400"
          />
          <span className="text-xs font-semibold text-gray-900 dark:text-white">
            {bid.bidNumber}
          </span>
        </div>
        <span
          className={`rounded-full px-2 py-0.5 text-[10px] font-medium ${
            remaining === "Expired"
              ? "bg-gray-100 dark:bg-gray-800 text-gray-500 dark:text-gray-400"
              : "bg-amber-50 text-amber-700 dark:bg-amber-500/15 dark:text-amber-400"
          }`}
        >
          {remaining}
        </span>
      </div>

      {/* Product */}
      <div className="mb-2 flex gap-2.5">
        <img
          src={bid.productImage}
          alt={bid.productName}
          className="h-12 w-12 rounded-lg object-cover bg-gray-100 dark:bg-gray-800"
        />
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-medium text-gray-800 dark:text-gray-100">
            {bid.productName}
          </p>
          <p className="text-[11px] text-gray-400 dark:text-gray-500">
            Asking: {formatCurrency(bid.askingPrice)}
          </p>
        </div>
      </div>

      {/* Bid Info */}
      <div className="mb-2 grid grid-cols-2 gap-2 rounded-lg bg-gray-50 p-2 dark:bg-gray-900/50">
        <div>
          <p className="text-[10px] text-gray-400 dark:text-gray-500">This Bid</p>
          <p className={`text-sm font-bold ${isHighest ? "text-emerald-600" : "text-gray-800 dark:text-gray-200"}`}>
            {formatCurrency(bid.bidAmount)}
          </p>
        </div>
        <div>
          <p className="text-[10px] text-gray-400 dark:text-gray-500">Highest</p>
          <p className="text-sm font-bold text-indigo-600 dark:text-indigo-400">{formatCurrency(bid.highestBid)}</p>
        </div>
      </div>

      {/* Bidder */}
      <div className="flex items-center justify-between border-t border-gray-100 pt-2 dark:border-gray-700">
        <div className="min-w-0">
          <p className="truncate text-xs font-medium text-gray-700 dark:text-gray-300">
            {bid.bidderName}
          </p>
          <p className="text-[10px] text-gray-400 dark:text-gray-500">{formatDate(bid.bidDate)}</p>
        </div>
        {isHighest && (
          <span className="rounded-full bg-emerald-50 px-2 py-0.5 text-[10px] font-semibold text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-400">
            Highest
          </span>
        )}
      </div>
    </div>
  );
}

/* ============================================================================
   COLUMN
   ============================================================================ */

function BidColumn({
  status,
  bids,
  collapsed,
  onToggleCollapse,
  dragOver,
  onDragOver,
  onDragLeave,
  onDrop,
  onOpenBid,
  onDragStartBid,
  selectedIds,
  onToggleSelect,
}: {
  status: (typeof STATUSES)[0];
  bids: Bid[];
  collapsed: boolean;
  onToggleCollapse: () => void;
  dragOver: boolean;
  onDragOver: (e: DragEvent) => void;
  onDragLeave: () => void;
  onDrop: (e: DragEvent) => void;
  onOpenBid: (id: string) => void;
  onDragStartBid: (bid: Bid) => void;
  selectedIds: Set<string>;
  onToggleSelect: (id: string) => void;
}) {
  return (
    <div
      className={`flex w-[280px] shrink-0 flex-col rounded-2xl border transition-colors ${
        dragOver
          ? "border-indigo-400 bg-indigo-50/50 dark:bg-indigo-500/10"
          : "border-gray-200 bg-gray-50/80 dark:border-gray-700 dark:bg-gray-900/50"
      }`}
      onDragOver={onDragOver}
      onDragLeave={onDragLeave}
      onDrop={onDrop}
    >
      <div className="flex items-center justify-between px-3 py-3">
        <div className="flex items-center gap-2">
          <span className={`h-2.5 w-2.5 rounded-full ${status.dot}`} />
          <h3 className="text-sm font-semibold text-gray-800 dark:text-gray-100">{status.title}</h3>
          <span className="rounded-full bg-gray-200 px-1.5 py-0.5 text-[10px] font-medium text-gray-600 dark:bg-gray-700 dark:text-gray-300">
            {bids.length}
          </span>
        </div>
        <button
          onClick={onToggleCollapse}
          className="rounded-lg p-1 text-gray-400 dark:text-gray-500 hover:bg-gray-200 dark:hover:bg-gray-700"
        >
          <svg
            className={`h-4 w-4 transition-transform ${collapsed ? "rotate-180" : ""}`}
            fill="none"
            viewBox="0 0 24 24"
            stroke="currentColor"
          >
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 9l-7 7-7-7" />
          </svg>
        </button>
      </div>

      {!collapsed && (
        <div
          className="flex flex-1 flex-col gap-2.5 overflow-y-auto px-2.5 pb-3"
          style={{ maxHeight: "calc(100vh - 280px)" }}
        >
          {bids.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-8 text-center">
              <div className="mb-2 rounded-full bg-gray-100 p-3 dark:bg-gray-800">
                <svg className="h-5 w-5 text-gray-400 dark:text-gray-500" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M12 8c-1.657 0-3 .895-3 2s1.343 2 3 2 3 .895 3 2-1.343 2-3 2m0-8c1.11 0 2.08.402 2.599 1M12 8V7m0 1v8m0 0v1m0-1c-1.11 0-2.08-.402-2.599-1M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
                </svg>
              </div>
              <p className="text-xs text-gray-400 dark:text-gray-500">No bids</p>
            </div>
          ) : (
            bids.map((bid) => (
              <BidCard
                key={bid.id}
                bid={bid}
                onOpen={() => onOpenBid(bid.id)}
                onDragStart={() => onDragStartBid(bid)}
                isSelected={selectedIds.has(bid.id)}
                onToggleSelect={() => onToggleSelect(bid.id)}
              />
            ))
          )}
        </div>
      )}
    </div>
  );
}

/* ============================================================================
   DETAIL PANEL
   ============================================================================ */

function BidDetailPanel({
  bid,
  onClose,
  onUpdateStatus,
}: {
  bid: Bid;
  onClose: () => void;
  onUpdateStatus: (status: BidStatus) => void;
}) {
  const allowed = VALID_TRANSITIONS[bid.status];
  const remaining = getRemainingTime(bid.auctionEnd);

  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-black/40 backdrop-blur-sm">
      <div className="flex h-full w-full max-w-lg flex-col bg-white shadow-2xl dark:bg-gray-900">
        <div className="flex items-center justify-between border-b border-gray-100 px-5 py-4 dark:border-gray-800">
          <div>
            <h2 className="text-lg font-bold text-gray-900 dark:text-white">{bid.bidNumber}</h2>
            <p className="text-xs text-gray-400 dark:text-gray-500">Placed {formatDate(bid.bidDate)}</p>
          </div>
          <button
            onClick={onClose}
            className="rounded-lg p-2 text-gray-400 dark:text-gray-500 hover:bg-gray-100 dark:hover:bg-gray-800"
          >
            <svg className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
            </svg>
          </button>
        </div>

        <div className="flex-1 overflow-y-auto px-5 py-4 space-y-5">
          {/* Status */}
          <div className="flex flex-wrap gap-2">
            <span className={`rounded-full px-3 py-1 text-xs font-semibold ${STATUSES.find(s => s.id === bid.status)?.color}`}>
              {bid.status}
            </span>
            <span className={`rounded-full px-3 py-1 text-xs font-semibold ${
              remaining === "Expired" ? "bg-gray-100 dark:bg-gray-800 text-gray-600 dark:text-gray-300" : "bg-amber-50 text-amber-700 dark:bg-amber-500/10 dark:text-amber-300"
            }`}>
              {remaining}
            </span>
          </div>

          {/* Product */}
          <section>
            <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-gray-400 dark:text-gray-500">Product</h3>
            <div className="flex gap-3 rounded-xl border border-gray-100 p-3 dark:border-gray-700">
              <img src={bid.productImage} alt="" className="h-16 w-16 rounded-lg object-cover" />
              <div>
                <p className="font-medium text-gray-900 dark:text-white">{bid.productName}</p>
                <p className="text-sm text-gray-500 dark:text-gray-400">Asking Price: {formatCurrency(bid.askingPrice)}</p>
              </div>
            </div>
          </section>

          {/* Bid Amounts */}
          <section>
            <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-gray-400 dark:text-gray-500">Bid Details</h3>
            <div className="grid grid-cols-2 gap-3">
              <div className="rounded-xl border border-gray-100 bg-gray-50 p-3 dark:border-gray-700 dark:bg-gray-800">
                <p className="text-xs text-gray-400 dark:text-gray-500">This Bid</p>
                <p className="text-lg font-bold text-gray-900 dark:text-white">{formatCurrency(bid.bidAmount)}</p>
              </div>
              <div className="rounded-xl border border-indigo-100 bg-indigo-50 p-3 dark:border-indigo-500/30 dark:bg-indigo-500/10">
                <p className="text-xs text-indigo-500">Highest Bid</p>
                <p className="text-lg font-bold text-indigo-700 dark:text-indigo-300">{formatCurrency(bid.highestBid)}</p>
              </div>
            </div>
          </section>

          {/* Bidder */}
          <section>
            <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-gray-400 dark:text-gray-500">Bidder</h3>
            <div className="rounded-xl border border-gray-100 bg-gray-50 p-3 dark:border-gray-700 dark:bg-gray-800">
              <p className="font-medium text-gray-900 dark:text-white">{bid.bidderName}</p>
              <p className="text-sm text-gray-500 dark:text-gray-400">{bid.bidderEmail}</p>
            </div>
          </section>

          {/* Bid History */}
          {bid.previousBids.length > 0 && (
            <section>
              <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-gray-400 dark:text-gray-500">
                Bid History ({bid.previousBids.length})
              </h3>
              <div className="space-y-2">
                {bid.previousBids
                  .sort((a, b) => b.amount - a.amount)
                  .map((pb, idx) => (
                    <div
                      key={idx}
                      className="flex items-center justify-between rounded-lg border border-gray-100 px-3 py-2 dark:border-gray-700"
                    >
                      <div>
                        <p className="text-sm font-medium text-gray-800 dark:text-gray-200">{pb.bidder}</p>
                        <p className="text-[10px] text-gray-400 dark:text-gray-500">{formatDate(pb.date)}</p>
                      </div>
                      <p className="text-sm font-semibold text-gray-700 dark:text-gray-300">
                        {formatCurrency(pb.amount)}
                      </p>
                    </div>
                  ))}
              </div>
            </section>
          )}

          {/* Actions */}
          {allowed.length > 0 && (
            <section>
              <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-gray-400 dark:text-gray-500">Actions</h3>
              <div className="flex flex-wrap gap-2">
                {allowed.includes("Accepted") && (
                  <button
                    onClick={() => onUpdateStatus("Accepted")}
                    className="rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-emerald-700"
                  >
                    Accept Bid
                  </button>
                )}
                {allowed.includes("Rejected") && (
                  <button
                    onClick={() => onUpdateStatus("Rejected")}
                    className="rounded-lg bg-red-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-red-700"
                  >
                    Reject Bid
                  </button>
                )}
                {allowed.includes("Reviewing") && (
                  <button
                    onClick={() => onUpdateStatus("Reviewing")}
                    className="rounded-lg bg-amber-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-amber-700"
                  >
                    Mark Reviewing
                  </button>
                )}
              </div>
            </section>
          )}
        </div>
      </div>
    </div>
  );
}

/* ============================================================================
   MAIN
   ============================================================================ */

void INITIAL_BIDS;

export default function Bids() {
  const [bids, setBids] = useState<Bid[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [search, setSearch] = useState("");
  const [filters, setFilters] = useState<Filters>({
    search: "",
    status: "",
    minBid: "",
    maxBid: "",
    product: "",
  });
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [collapsedColumns, setCollapsedColumns] = useState<Set<BidStatus>>(new Set());
  const [draggedBid, setDraggedBid] = useState<Bid | null>(null);
  const [dragOverColumn, setDragOverColumn] = useState<BidStatus | null>(null);
  const [openBidId, setOpenBidId] = useState<string | null>(null);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [toasts, setToasts] = useState<{ id: string; message: string }[]>([]);
  const [hideEmpty, setHideEmpty] = useState(false);

  const pushToast = (message: string) => {
    const id = uid("toast");
    setToasts((prev) => [...prev, { id, message }]);
    setTimeout(() => setToasts((prev) => prev.filter((t) => t.id !== id)), 3000);
  };

  const loadBids = useCallback(async () => {
    const token = localStorage.getItem("token") || "";
    if (!token) {
      setBids([]);
      setLoading(false);
      setError("Sign in with a seller account to view bids.");
      return;
    }
    try {
      const response = await fetch(`${API_BASE}/seller/bids?limit=100`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      const result = await response.json();
      if (!response.ok || !result.success) {
        throw new Error(result.message || "Unable to load bids");
      }
      setBids(Array.isArray(result.data) ? result.data : []);
      setError("");
    } catch (loadError) {
      setBids([]);
      setError(loadError instanceof Error ? loadError.message : "Unable to load bids");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadBids();
    const refresh = window.setInterval(() => void loadBids(), 30000);
    return () => window.clearInterval(refresh);
  }, [loadBids]);

  const filteredBids = useMemo(() => {
    let list = [...bids];
    if (search.trim()) {
      const q = search.toLowerCase();
      list = list.filter(
        (b) =>
          b.bidNumber.toLowerCase().includes(q) ||
          b.productName.toLowerCase().includes(q) ||
          b.bidderName.toLowerCase().includes(q)
      );
    }
    if (filters.status) list = list.filter((b) => b.status === filters.status);
    if (filters.minBid) list = list.filter((b) => b.bidAmount >= Number(filters.minBid));
    if (filters.maxBid) list = list.filter((b) => b.bidAmount <= Number(filters.maxBid));
    return list;
  }, [bids, search, filters]);

  const columnsToRender = hideEmpty
    ? STATUSES.filter((s) => filteredBids.some((b) => b.status === s.id))
    : STATUSES;

  function handleDrop(toStatus: BidStatus) {
    setDragOverColumn(null);
    if (!draggedBid) return;
    if (draggedBid.status === toStatus) {
      setDraggedBid(null);
      return;
    }
    const allowed = VALID_TRANSITIONS[draggedBid.status];
    if (!allowed.includes(toStatus)) {
      pushToast(`Cannot move from ${draggedBid.status} to ${toStatus}`);
      setDraggedBid(null);
      return;
    }
    void updateBidStatus(draggedBid.id, toStatus);
    setDraggedBid(null);
  }

  function toggleSelect(id: string) {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  async function updateBidStatus(id: string, status: BidStatus) {
    const token = localStorage.getItem("token") || "";
    try {
      const response = await fetch(`${API_BASE}/seller/bids/${id}/status`, {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ status }),
      });
      const result = await response.json();
      if (!response.ok || !result.success) {
        throw new Error(result.message || "Unable to update bid");
      }
      await loadBids();
      pushToast(`Bid marked as ${status}`);
      setOpenBidId(null);
    } catch (updateError) {
      pushToast(updateError instanceof Error ? updateError.message : "Unable to update bid");
    }
  }

  const openBid = bids.find((b) => b.id === openBidId) || null;
  const activeFilterCount = Object.values(filters).filter(Boolean).length;

  if (loading) {
    return <LoadingState variant="table" rows={5} label="Loading auction bids…" />;
  }

  return (
    <div className="w-full max-w-full min-w-0 overflow-hidden">
      {error && <p role="alert" className="mb-4 rounded-lg bg-red-50 dark:bg-red-500/10 p-3 text-sm text-red-700 dark:text-red-300">{error}</p>}
      {loading && <p role="status" className="mb-4 flex items-center gap-2 text-sm text-gray-500 dark:text-gray-400"><Spinner size="sm" /> Loading auction bids…</p>}
    

      {/* Header */}
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-gray-900 dark:text-white">Bidding</h1>
          <p className="text-sm text-gray-500 dark:text-gray-400">
            {loading ? "Loading live bids…" : `${filteredBids.length} live bid${filteredBids.length !== 1 ? "s" : ""} found`}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="relative">
            <svg className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-400 dark:text-gray-500" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
            </svg>
            <input
              type="text"
              placeholder="Search bids..."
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

          <button
            onClick={() => setHideEmpty((v) => !v)}
            className="h-9 rounded-xl border border-gray-200 bg-white px-3 text-sm font-medium text-gray-600 hover:bg-gray-50 dark:hover:bg-gray-800 dark:border-gray-700 dark:bg-gray-800 dark:text-gray-300"
          >
            {hideEmpty ? "Show Empty" : "Hide Empty"}
          </button>
        </div>
      </div>

      {/* Filters */}
      {filtersOpen && (
        <div className="mb-5 grid grid-cols-2 gap-3 rounded-2xl border border-gray-200 bg-white p-4 dark:border-gray-700 dark:bg-gray-800 sm:grid-cols-4">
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
            <label className="mb-1 block text-xs font-medium text-gray-500 dark:text-gray-400">Min Bid</label>
            <input
              type="number"
              value={filters.minBid}
              onChange={(e) => setFilters((f) => ({ ...f, minBid: e.target.value }))}
              placeholder="0"
              className="h-9 w-full rounded-lg border border-gray-200 bg-white px-2 text-sm dark:border-gray-600 dark:bg-gray-900 dark:text-white"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-gray-500 dark:text-gray-400">Max Bid</label>
            <input
              type="number"
              value={filters.maxBid}
              onChange={(e) => setFilters((f) => ({ ...f, maxBid: e.target.value }))}
              placeholder="∞"
              className="h-9 w-full rounded-lg border border-gray-200 bg-white px-2 text-sm dark:border-gray-600 dark:bg-gray-900 dark:text-white"
            />
          </div>
          <div className="flex items-end">
            <button
              onClick={() =>
                setFilters({ search: "", status: "", minBid: "", maxBid: "", product: "" })
              }
              className="h-9 w-full rounded-lg border border-gray-200 text-sm font-medium text-gray-600 hover:bg-gray-50 dark:hover:bg-gray-800 dark:border-gray-600 dark:text-gray-300"
            >
              Clear All
            </button>
          </div>
        </div>
      )}

      {/* Bulk */}
      {selectedIds.size > 0 && (
        <div className="mb-4 flex items-center gap-3 rounded-xl border border-indigo-200 bg-indigo-50 px-4 py-2.5 dark:border-indigo-500/30 dark:bg-indigo-500/10">
          <span className="text-sm font-medium text-indigo-700 dark:text-indigo-300">
            {selectedIds.size} selected
          </span>
          <button onClick={() => setSelectedIds(new Set())} className="text-xs text-indigo-600 dark:text-indigo-400 hover:underline">
            Clear
          </button>
        </div>
      )}

      {/* Kanban */}
      <div className="flex gap-4 overflow-x-auto pb-4" style={{ scrollbarWidth: "thin" }}>
        {columnsToRender.map((status) => (
          <BidColumn
            key={status.id}
            status={status}
            bids={filteredBids.filter((b) => b.status === status.id)}
            collapsed={collapsedColumns.has(status.id)}
            onToggleCollapse={() => {
              setCollapsedColumns((prev) => {
                const next = new Set(prev);
                if (next.has(status.id)) next.delete(status.id);
                else next.add(status.id);
                return next;
              });
            }}
            dragOver={dragOverColumn === status.id}
            onDragOver={(e) => {
              e.preventDefault();
              setDragOverColumn(status.id);
            }}
            onDragLeave={() => setDragOverColumn(null)}
            onDrop={(e) => {
              e.preventDefault();
              handleDrop(status.id);
            }}
            onOpenBid={setOpenBidId}
            onDragStartBid={setDraggedBid}
            selectedIds={selectedIds}
            onToggleSelect={toggleSelect}
          />
        ))}
      </div>

      {openBid && (
        <BidDetailPanel
          bid={openBid}
          onClose={() => setOpenBidId(null)}
          onUpdateStatus={(status) => updateBidStatus(openBid.id, status)}
        />
      )}

      <Toasts toasts={toasts} />
    </div>
  );
}
