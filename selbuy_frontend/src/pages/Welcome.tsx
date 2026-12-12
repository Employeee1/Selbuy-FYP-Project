import { BIDDING_ENABLED } from "../lib/features";
import { roleLabel } from "../lib/sellerType";
import { displayCondition, isUsedCondition } from "../lib/condition";
import { appNavigate } from "../lib/navigation";
import React, {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { API_BASE } from "../lib/api";
import { CATEGORY_TREE } from "../lib/categories";
import SearchSuggest, { saveRecentSearch } from "../components/ecommerce/SearchSuggest";
import { connectRealtime } from "../lib/realtime";
import { useTheme } from "../context/ThemeContext";
import {
  getRecommendationHeaders,
  trackRecommendationSignal,
} from "../lib/recommendationSignals";
import { LOADING_IMG } from "../lib/loadingImage";
import {
  Search,
  Heart,
  Sparkles,
  Gavel,
  MapPin,
  Star,
  Zap,
  Menu,
  X,
  ChevronRight,
  LogIn,
  UserPlus,
  SlidersHorizontal,
  Store,
  Bell,
  Tag,
  Package,
  ChevronDown,
  ShoppingCart,
  LayoutGrid,
  List as ListIcon,
  Plus,
  Minus,
  Check,
  Sun,
  Moon,
  Trash2,
  Smartphone,
  Laptop,
  Cpu,
  Shirt,
  Car,
  Home,
  Dumbbell,
  Gamepad2,
  Camera,
  Watch,
  ShoppingBag,
  BookOpen,
  Loader2,
  User,
  LogOut,
  LayoutDashboard,
  Wallet,
  UserCog,
} from "lucide-react";

/* ============================================================
   SELBUY — Product-First Marketplace (E-Commerce Redesign)
   Guest session + DB-backed cart + auto-merge on login
   ============================================================ */

/* ---------- Guest session helpers ---------- */
const GUEST_ID_KEY = "selbuy_guest_id";

async function ensureGuestSession(): Promise<string> {
  try {
    const res = await fetch(`${API_BASE}/guest/session`, {
      method: "POST",
      credentials: "include",
      headers: { Accept: "application/json" },
    });
    const json = await res.json();
    if (json.success && json.guestId) {
      localStorage.setItem(GUEST_ID_KEY, json.guestId);
      return json.guestId;
    }
  } catch {
    /* offline fallback */
  }
  let guestId = localStorage.getItem(GUEST_ID_KEY) ?? "";
  if (!guestId) {
    const bytes = new Uint8Array(16);
    globalThis.crypto.getRandomValues(bytes);
    bytes[6] = (bytes[6] & 0x0f) | 0x40;
    bytes[8] = (bytes[8] & 0x3f) | 0x80;
    const hex = [...bytes].map((byte) => byte.toString(16).padStart(2, "0")).join("");
    guestId = `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
    localStorage.setItem(GUEST_ID_KEY, guestId);
  }
  return guestId;
}

function getAuthToken(): string {
  const token = localStorage.getItem("token");
  if (token) return token;
  try {
    const user = JSON.parse(localStorage.getItem("user") || "null");
    return typeof user?.token === "string" ? user.token : "";
  } catch {
    return "";
  }
}

function getGuestId(): string {
  return localStorage.getItem(GUEST_ID_KEY) || "";
}

function isLoggedIn(): boolean {
  return Boolean(getAuthToken());
}

type SessionUser = { name: string; role: string; label: string };

function getSessionUser(): SessionUser | null {
  if (!getAuthToken()) return null;
  try {
    const user = JSON.parse(localStorage.getItem("user") || "null");
    const role = String(user?.role || "buyer").toLowerCase();
    const name = String(user?.name || user?.full_name || user?.email || "My Account");
    return { name, role, label: role === "seller" ? roleLabel(user) : `${role} account` };
  } catch {
    return { name: "My Account", role: "buyer", label: "buyer account" };
  }
}

const ACCOUNT_LINKS: Record<string, { label: string; href: string }[]> = {
  buyer: [
    { label: "Profile", href: "/profile" },
    { label: "My Account", href: "/buyer/dashboard" },
    { label: "Wishlist", href: "/buyer/wishlist" },
    { label: "My Orders", href: "/buyer/orders" },
    { label: "Wallet (Soon)", href: "/buyer/my-wallet" },
    ...(BIDDING_ENABLED ? [{ label: "My Bids", href: "/buyer/bids" }] : []),
  ],
  seller: [
    { label: "Seller Dashboard", href: "/seller/dashboard" },
    { label: "My Products", href: "/seller/products" },
    { label: "Orders", href: "/seller/orders" },
  ],
  admin: [{ label: "Admin Dashboard", href: "/admin/dashboard" }],
  staff: [{ label: "Admin Dashboard", href: "/admin/dashboard" }],
};

const ACCOUNT_ICONS: Record<string, typeof User> = {
  "/profile": UserCog,
  "/buyer/dashboard": LayoutDashboard,
  "/buyer/wishlist": Heart,
  "/buyer/orders": Package,
  "/buyer/my-wallet": Wallet,
  "/buyer/bids": Gavel,
  "/seller/products": Store,
  "/seller/orders": Package,
};

function signOut() {
  try {
    localStorage.removeItem("user");
    localStorage.removeItem("token");
  } catch {
    /* ignore */
  }
  window.location.href = "/welcome";
}

/* ---------- API helpers ---------- */
// One cart API for everyone: /api/cart uses the signed-in user's cart when a token is sent,
// otherwise the guest cart. (Guest items are merged into the user's cart at login.)
async function cartHeaders(json = false): Promise<Record<string, string>> {
  const headers: Record<string, string> = json ? { "Content-Type": "application/json" } : {};
  const token = getAuthToken();
  if (token) headers.Authorization = `Bearer ${token}`;
  else headers["x-guest-id"] = await ensureGuestSession();
  return headers;
}

async function cartRequest(path: string, init: RequestInit, fallbackMessage: string) {
  const response = await fetch(`${API_BASE}/cart${path}`, { credentials: "include", ...init });
  const result = await response.json().catch(() => ({}));
  if (!response.ok || !result.success) throw new Error(result.message || fallbackMessage);
  return result;
}

async function apiGuestCartAdd(productId: string, qty = 1) {
  await cartRequest("", {
    method: "POST",
    headers: await cartHeaders(true),
    body: JSON.stringify({ product_id: productId, quantity: qty }),
  }, "Unable to add item to cart");
}

async function apiGuestCartUpdate(productId: string, qty: number) {
  await cartRequest(`/${encodeURIComponent(productId)}`, {
    method: "PATCH",
    headers: await cartHeaders(true),
    body: JSON.stringify({ quantity: qty }),
  }, "Unable to update cart");
}

async function apiGuestCartRemove(productId: string) {
  await cartRequest(`/${encodeURIComponent(productId)}`, {
    method: "DELETE",
    headers: await cartHeaders(),
  }, "Unable to remove cart item");
}

async function apiGuestTrackView(productId: string) {
  const guestId = getGuestId();
  try {
    await fetch(`${API_BASE}/guest/track-view`, {
      method: "POST",
      credentials: "include",
      headers: {
        "Content-Type": "application/json",
        "x-guest-id": guestId,
      },
      body: JSON.stringify({ productId }),
    });
  } catch {
    /* ignore */
  }
}

async function apiFetchGuestCart(): Promise<CartItem[]> {
  const result = await cartRequest("", { headers: await cartHeaders() }, "Unable to load cart");
  const rows = Array.isArray(result.items) ? result.items : Array.isArray(result.data) ? result.data : [];
  return rows.map((item: any) => ({
    id: String(item.product_id || item.id),
    title: item.title || "",
    price: Number(item.price || 0),
    image: item.image || item.images?.[0] || FALLBACK_IMG,
    qty: Number(item.qty ?? item.quantity ?? 1),
  }));
}

/* ---------- Motion constants ---------- */

const FONT_ID = "selbuy-marketplace-fonts";
function useFonts() {
  useEffect(() => {
    if (document.getElementById(FONT_ID)) return;
    const l = document.createElement("link");
    l.id = FONT_ID;
    l.rel = "stylesheet";
    l.href =
      "https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&family=Plus+Jakarta+Sans:wght@500;600;700;800&display=swap";
    document.head.appendChild(l);
  }, []);
}

function useReducedMotion() {
  const [reduced, setReduced] = useState(
    () =>
      typeof window !== "undefined" &&
      !!window.matchMedia &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches
  );
  useEffect(() => {
    if (!window.matchMedia) return;
    const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
    const on = () => setReduced(mq.matches);
    mq.addEventListener("change", on);
    return () => mq.removeEventListener("change", on);
  }, []);
  return reduced;
}

function reducedMotionQuery() {
  return (
    typeof window !== "undefined" &&
    !!window.matchMedia &&
    window.matchMedia("(prefers-reduced-motion: reduce)").matches
  );
}

function useReveal(th = 0.12) {
  const ref = useRef<HTMLDivElement>(null);
  const [v, setV] = useState(false);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const obs = new IntersectionObserver(
      ([e]) => {
        if (e.isIntersecting) {
          setV(true);
          obs.unobserve(el);
        }
      },
      { threshold: th }
    );
    obs.observe(el);
    return () => obs.disconnect();
  }, [th]);
  return [ref, v] as const;
}

function Reveal({
  children,
  delay = 0,
}: {
  children: React.ReactNode;
  delay?: number;
}) {
  const [ref, v] = useReveal();
  return (
    <div
      ref={ref}
      className={`reveal${v ? " in" : ""}`}
      style={{ transitionDelay: `${delay}s` }}
    >
      {children}
    </div>
  );
}

const C = {
  bg: "var(--bg)",
  bg2: "var(--bg2)",
  card: "var(--card)",
  border: "var(--border)",
  borderH: "var(--borderH)",
  text: "var(--text)",
  muted: "var(--muted)",
  dim: "var(--dim)",
  blue: "var(--accent)",
  cyan: "var(--cyan)",
  price: "var(--price)",
  red: "var(--red)",
  gold: "var(--gold)",
  green: "var(--green)",
  orange: "var(--orange)",
  white: "#FFFFFF",
};

const FALLBACK_IMG = LOADING_IMG;


function CatIcon({ name, size = 22 }: { name: string; size?: number }) {
  const props = { size, strokeWidth: 1.75, style: { color: "var(--accent)" } };
  switch (name) {
    case "phone": return <Smartphone {...props} />;
    case "laptop": return <Laptop {...props} />;
    case "cpu": return <Cpu {...props} />;
    case "shirt": return <Shirt {...props} />;
    case "car": return <Car {...props} />;
    case "home": return <Home {...props} />;
    case "dumbbell": return <Dumbbell {...props} />;
    case "game": return <Gamepad2 {...props} />;
    case "camera": return <Camera {...props} />;
    case "watch": return <Watch {...props} />;
    case "bag": return <ShoppingBag {...props} />;
    case "book": return <BookOpen {...props} />;
    default: return <Package {...props} />;
  }
}

interface ApiProduct {
  id: string;
  title: string;
  description?: string;
  price: number;
  old_price?: number;
  category: string;
  condition?: string;
  location?: string;
  images?: string[];
  status?: string;
  views?: number;
  rating?: number;
  is_auction?: boolean;
  created_at?: string;
  seller?: { id: string; name: string; email?: string; seller_type?: string | null };
  current_bid?: number;
  bidders?: number;
  ends_in_sec?: number;
}

function diversifyProductsBySeller(products: ApiProduct[]): ApiProduct[] {
  const sellerQueues = new Map<string, { products: ApiProduct[]; index: number }>();
  const sellerOrder: string[] = [];

  for (const product of products) {
    const sellerKey = product.seller?.id || `product:${product.id}`;
    const queue = sellerQueues.get(sellerKey);
    if (queue) {
      queue.products.push(product);
    } else {
      sellerQueues.set(sellerKey, { products: [product], index: 0 });
      sellerOrder.push(sellerKey);
    }
  }

  const diversified: ApiProduct[] = [];
  let hasProducts = true;
  while (hasProducts) {
    hasProducts = false;
    for (const sellerKey of sellerOrder) {
      const queue = sellerQueues.get(sellerKey);
      const product = queue?.products[queue.index];
      if (queue && product) {
        diversified.push(product);
        queue.index += 1;
        hasProducts = true;
      }
    }
  }
  return diversified;
}

interface CartItem {
  id: string;
  title: string;
  price: number;
  image: string;
  qty: number;
}

function formatPrice(n: number) {
  return `Rs. ${Number(n || 0).toLocaleString("en-PK")}`;
}

function flyRectFrom(el: HTMLElement | null): DOMRect | null {
  if (!el) return null;
  const root = el.closest("[data-fly-root]");
  const box = root?.querySelector("[data-fly-box]") as HTMLElement | null;
  return (box || el).getBoundingClientRect();
}

/* ---------- Dominant color ---------- */
function hashHue(s: string) {
  let h = 0;
  for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) >>> 0;
  return h % 360;
}
function hslToRgb(h: number, s: number, l: number): [number, number, number] {
  const k = (n: number) => (n + h / 30) % 12;
  const a = s * Math.min(l, 1 - l);
  const f = (n: number) =>
    l - a * Math.max(-1, Math.min(k(n) - 3, Math.min(9 - k(n), 1)));
  return [
    Math.round(f(0) * 255),
    Math.round(f(8) * 255),
    Math.round(f(4) * 255),
  ];
}
function useDominantColor(src: string, seed: string): [number, number, number] {
  const [rgb, setRgb] = useState<[number, number, number]>(() =>
    hslToRgb(hashHue(seed), 0.55, 0.6)
  );
  useEffect(() => {
    let dead = false;
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.onload = () => {
      try {
        const c = document.createElement("canvas");
        c.width = c.height = 16;
        const x = c.getContext("2d");
        if (!x) return;
        x.drawImage(img, 0, 0, 16, 16);
        const d = x.getImageData(0, 0, 16, 16).data;
        let r = 0, g = 0, b = 0, n = 0;
        for (let i = 0; i < d.length; i += 4) {
          if (d[i + 3] < 200) continue;
          const mx = Math.max(d[i], d[i + 1], d[i + 2]);
          const mn = Math.min(d[i], d[i + 1], d[i + 2]);
          if (mx > 242 && mn > 232) continue;
          r += d[i]; g += d[i + 1]; b += d[i + 2]; n++;
        }
        if (n && !dead)
          setRgb([
            Math.round(r / n),
            Math.round(g / n),
            Math.round(b / n),
          ]);
      } catch {
        /* ignore */
      }
    };
    img.src = src;
    return () => {
      dead = true;
    };
  }, [src]);
  return rgb;
}

/* ---------- AddToCartButton ---------- */
function AddToCartButton({
  onAdd,
  compact,
  secondary,
  block,
}: {
  onAdd: (btn: HTMLButtonElement) => void;
  compact?: boolean;
  secondary?: boolean;
  block?: boolean;
}) {
  const [phase, setPhase] = useState<"idle" | "loading" | "success">("idle");
  const btnRef = useRef<HTMLButtonElement>(null);
  const timers = useRef<number[]>([]);
  useEffect(
    () => () => timers.current.forEach((t) => window.clearTimeout(t)),
    []
  );

  const click = (e: React.MouseEvent) => {
    e.stopPropagation();
    if (phase !== "idle") return;
    setPhase("loading");
    timers.current.push(
      window.setTimeout(() => {
        if (btnRef.current) onAdd(btnRef.current);
        setPhase("success");
        timers.current.push(
          window.setTimeout(() => setPhase("idle"), 1700)
        );
      }, 650)
    );
  };

  return (
    <button
      ref={btnRef}
      onClick={click}
      disabled={phase === "loading"}
      aria-live="polite"
      className={`atc is-${phase}${compact ? " atc-compact" : ""}${
        secondary ? " atc-secondary" : ""
      }${block ? " atc-block" : ""}`}
    >
      <span className="atc-ok" />
      <span className="atc-label">
        <ShoppingCart size={14} /> {compact ? "Add" : "Add to Cart"}
      </span>
      <span className="atc-spin">
        <i />
      </span>
      <span className="atc-check">
        <Check size={17} strokeWidth={3} />
      </span>
    </button>
  );
}

/* ---------- Infinite scroll ---------- */
/** Calls onLoad whenever this marker comes near the bottom of the screen (replaces "Load more"). */
function AutoLoadMore({ onLoad }: { onLoad: () => void }) {
  const ref = useRef<HTMLDivElement>(null);
  const onLoadRef = useRef(onLoad);
  onLoadRef.current = onLoad;
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    // start loading ~600px before the shopper reaches the end, so the next cards are ready
    const obs = new IntersectionObserver(
      (entries) => { if (entries.some((e) => e.isIntersecting)) onLoadRef.current(); },
      { rootMargin: "0px 0px 600px 0px" }
    );
    obs.observe(el);
    return () => obs.disconnect();
  }, []);
  return (
    <div ref={ref} aria-hidden="true" style={{ display: "flex", justifyContent: "center", padding: "8px 0", color: "var(--dim)" }}>
      <Loader2 size={20} className="animate-spin" style={{ animation: "sb-spin 1s linear infinite" }} />
    </div>
  );
}

/* ---------- Product Detail Modal ---------- */
function ProductDetail(props: {
  product: ApiProduct | null;
  originRect: DOMRect | null;
  reduced: boolean;
  onClose: () => void;
  onBuy: () => void;
  onAddToCart: (btn: HTMLElement) => void;
  onBid?: () => void;
}) {
  if (!props.product) return null;
  return <ProductDetailInner key={props.product.id} {...props} product={props.product} />;
}

function ProductDetailInner({
  product,
  originRect,
  reduced,
  onClose,
  onBuy,
  onAddToCart,
  onBid,
}: {
  product: ApiProduct;
  originRect: DOMRect | null;
  reduced: boolean;
  onClose: () => void;
  onBuy: () => void;
  onAddToCart: (btn: HTMLElement) => void;
  onBid?: () => void;
}) {
  const [imgIdx, setImgIdx] = useState(0);
  const [closing, setClosing] = useState(false);
  const [tintOn, setTintOn] = useState(false);
  // When opened from a product card the hero image starts hidden and fades in once the panel
  // has popped in. (It used to wait for a fly-in animation that no longer exists, so it never
  // became visible and the image area stayed empty.)
  const [heroReady, setHeroReady] = useState(!originRect || reduced);
  const heroRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (heroReady) return;
    const t = window.setTimeout(() => setHeroReady(true), 120);
    return () => window.clearTimeout(t);
  }, [heroReady]);

  const images = product.images?.length ? product.images : [FALLBACK_IMG];
  const isAuction = !!product.is_auction;
  const price = isAuction ? product.current_bid || product.price : product.price;
  const discount =
    product.old_price && product.old_price > product.price
      ? Math.round(
          ((product.old_price - product.price) / product.old_price) * 100
        )
      : 0;
  const rgb = useDominantColor(images[0], product.id + product.title).join(",");

  useEffect(() => {
    if (product.id) {
      apiGuestTrackView(String(product.id));
      void trackRecommendationSignal("view", String(product.id));
    }
  }, [product.id]);

  useEffect(() => {
    const t = requestAnimationFrame(() => setTintOn(true));
    return () => cancelAnimationFrame(t);
  }, []);

  const close = useCallback(() => {
    if (closing) return;
    if (reduced) {
      onClose();
      return;
    }
    setClosing(true);
    window.setTimeout(onClose, 230);
  }, [closing, onClose, reduced]);

  useEffect(() => {
    const k = (e: KeyboardEvent) => e.key === "Escape" && close();
    window.addEventListener("keydown", k);
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      window.removeEventListener("keydown", k);
      document.body.style.overflow = prev;
    };
  }, [close]);

  return (
    <div
      role="dialog"
      aria-modal="true"
      className={`modal-root${closing ? " closing" : ""}`}
      onClick={close}
    >
      <div
        className="modal-tint"
        style={{
          opacity: tintOn ? 1 : 0,
          background: `radial-gradient(70% 60% at 50% 35%, rgba(${rgb},0.38), transparent 70%)`,
        }}
      />
      <div
        className="modal-panel detail-grid"
        data-fly-root
        onClick={(e) => e.stopPropagation()}
      >
        <div
          className="modal-panel-tint"
          style={{
            opacity: tintOn ? 1 : 0,
            background: `linear-gradient(155deg, rgba(${rgb},0.22) 0%, rgba(${rgb},0.05) 55%, transparent 100%)`,
          }}
        />

        <div className="modal-left">
          <div
            ref={heroRef}
            data-fly-box
            style={{
              position: "relative",
              borderRadius: 18,
              overflow: "hidden",
              background: "var(--skel)",
              aspectRatio: "4 / 3",
              marginBottom: 14,
            }}
          >
            <img
              src={images[imgIdx] || FALLBACK_IMG}
              alt={product.title}
              onError={(e) => {
                (e.target as HTMLImageElement).src = FALLBACK_IMG;
              }}
              style={{
                width: "100%",
                height: "100%",
                objectFit: "cover",
                opacity: heroReady ? 1 : 0,
                transition: "opacity .25s ease",
              }}
            />
            {isAuction && (
              <span
                className="badge badge-live"
                style={{ position: "absolute", top: 12, left: 12 }}
              >
                LIVE AUCTION
              </span>
            )}
          </div>
          {images.length > 1 && (
            <div
              style={{ display: "flex", gap: 8, overflowX: "auto" }}
              className="hide-scroll"
            >
              {images.map((src, i) => (
                <button
                  key={i}
                  onClick={() => setImgIdx(i)}
                  className="thumb"
                  style={{
                    borderColor: i === imgIdx ? "var(--accent)" : "var(--border)",
                  }}
                >
                  <img
                    src={src}
                    alt=""
                    style={{ width: "100%", height: "100%", objectFit: "cover" }}
                  />
                </button>
              ))}
            </div>
          )}
        </div>

        <div className="modal-info">
          <button onClick={close} aria-label="Close" className="modal-close">
            <X size={18} />
          </button>

          <div
            style={{
              fontSize: 12.5,
              color: C.dim,
              marginBottom: 8,
              letterSpacing: "0.02em",
            }}
          >
            {product.category || "Product"}
            {product.condition ? ` · ${displayCondition(product.condition)}` : ""}
          </div>
          <h2
            style={{
              fontFamily: "'Plus Jakarta Sans', sans-serif",
              fontSize: 26,
              fontWeight: 800,
              letterSpacing: "-0.02em",
              color: C.text,
              margin: "0 0 14px",
              lineHeight: 1.22,
              paddingRight: 44,
            }}
          >
            {product.title}
          </h2>

          {product.rating != null && (
            <div
              style={{
                display: "flex",
                alignItems: "center",
                gap: 6,
                marginBottom: 16,
              }}
            >
              <Star size={14} fill="#F59E0B" color="#F59E0B" />
              <span
                style={{ color: C.gold, fontWeight: 700, fontSize: 14 }}
              >
                {product.rating}
              </span>
            </div>
          )}

          <div style={{ marginBottom: 20 }}>
            <div className="price" style={{ fontSize: 32, color: C.price }}>
              {formatPrice(price)}
            </div>
            {product.old_price && !isAuction && (
              <div
                style={{
                  display: "flex",
                  alignItems: "center",
                  gap: 8,
                  marginTop: 5,
                }}
              >
                <span
                  style={{
                    fontSize: 14,
                    color: C.dim,
                    textDecoration: "line-through",
                  }}
                >
                  {formatPrice(product.old_price)}
                </span>
                {discount > 0 && (
                  <span
                    style={{
                      fontSize: 12,
                      fontWeight: 700,
                      background: "rgba(249,115,22,0.14)",
                      color: C.orange,
                      padding: "3px 9px",
                      borderRadius: 7,
                    }}
                  >
                    -{discount}%
                  </span>
                )}
              </div>
            )}
          </div>

          <div
            style={{
              display: "flex",
              flexWrap: "wrap",
              gap: 14,
              marginBottom: 18,
              fontSize: 13.5,
              color: C.muted,
            }}
          >
            <span style={{ display: "flex", alignItems: "center", gap: 5 }}>
              <MapPin size={14} style={{ color: "var(--accent)" }} />{" "}
              {product.location || "Pakistan"}
            </span>
            <span style={{ display: "flex", alignItems: "center", gap: 5 }}>
              <Store size={14} /> {product.seller?.name || "Seller"}
            </span>
          </div>

          {product.description && (
            <p
              style={{
                fontSize: 14,
                color: C.muted,
                lineHeight: 1.7,
                margin: "0 0 22px",
                maxHeight: 130,
                overflowY: "auto",
              }}
            >
              {product.description}
            </p>
          )}

          {isAuction ? (
            <button onClick={onBid} className="btn-grad btn-lg btn-block">
              Place Bid <Gavel size={16} />
            </button>
          ) : (
            <div style={{ display: "grid", gap: 10 }}>
              <button onClick={onBuy} className="btn-grad btn-lg btn-block">
                <ShoppingCart size={16} /> Buy Now
              </button>
              <AddToCartButton onAdd={onAddToCart} secondary block />
            </div>
          )}

          <p
            style={{
              fontSize: 12,
              color: C.dim,
              textAlign: "center",
              margin: "14px 0 0",
            }}
          >
            Login required to complete purchase
          </p>
        </div>
      </div>
    </div>
  );
}

/* ---------- Cart Drawer ---------- */
function CartDrawer({
  open,
  items,
  onClose,
  onQty,
  onRemove,
  onCheckout,
  error,
  syncing,
  loggedIn = false,
}: {
  loggedIn?: boolean;
  open: boolean;
  items: CartItem[];
  onClose: () => void;
  onQty: (id: string, d: number) => void;
  onRemove: (id: string) => void;
  onCheckout: () => void;
  error: string;
  syncing: boolean;
}) {
  const subtotal = items.reduce((s, i) => s + i.price * i.qty, 0);
  return (
    <div className={`drawer-root${open ? " open" : ""}`} aria-hidden={!open}>
      <div className="drawer-backdrop" onClick={onClose} />
      <aside className="drawer" role="dialog" aria-label="Shopping cart">
        <div className="drawer-head">
          <h3>
            Your Cart{" "}
            <span>({items.reduce((s, i) => s + i.qty, 0)})</span>
          </h3>
          <button
            onClick={onClose}
            aria-label="Close cart"
            className="nav-ico"
            style={{ color: "var(--muted)" }}
          >
            <X size={20} />
          </button>
        </div>

        <div className="drawer-body">
          {error && (
            <p role="alert" className="mb-3 rounded-lg border border-rose-500/30 bg-rose-500/10 p-3 text-sm text-rose-600">
              {error}
            </p>
          )}
          {syncing && <p role="status" className="mb-3 text-sm" style={{ color: C.dim }}>Syncing with your cart...</p>}
          {items.length === 0 ? (
            <div
              style={{
                textAlign: "center",
                padding: "70px 20px",
                color: C.muted,
              }}
            >
              <ShoppingBag
                size={42}
                style={{
                  color: "var(--accent)",
                  opacity: 0.6,
                  marginBottom: 12,
                }}
              />
              <p style={{ margin: 0, fontSize: 15 }}>Your cart is empty</p>
              <p style={{ margin: "6px 0 0", fontSize: 13, color: C.dim }}>
                Add something you love.
              </p>
            </div>
          ) : (
            items.map((it) => (
              <div key={it.id} className="cart-row">
                <img
                  src={it.image}
                  alt=""
                  onError={(e) =>
                    ((e.target as HTMLImageElement).src = FALLBACK_IMG)
                  }
                />
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div className="cart-title">{it.title}</div>
                  <div
                    className="price"
                    style={{
                      fontSize: 14.5,
                      color: C.price,
                      margin: "4px 0 8px",
                    }}
                  >
                    {formatPrice(it.price)}
                  </div>
                  <div
                    style={{ display: "flex", alignItems: "center", gap: 8 }}
                  >
                    <button
                      className="qty-btn"
                      onClick={() => onQty(it.id, -1)}
                      aria-label="Decrease"
                      disabled={syncing}
                    >
                      <Minus size={13} />
                    </button>
                    <span
                      style={{
                        minWidth: 18,
                        textAlign: "center",
                        fontWeight: 600,
                        fontSize: 13.5,
                      }}
                    >
                      {it.qty}
                    </span>
                    <button
                      className="qty-btn"
                      onClick={() => onQty(it.id, 1)}
                      aria-label="Increase"
                      disabled={syncing}
                    >
                      <Plus size={13} />
                    </button>
                  </div>
                </div>
                <button
                  className="qty-btn"
                  onClick={() => onRemove(it.id)}
                  aria-label="Remove"
                  disabled={syncing}
                  style={{ alignSelf: "flex-start" }}
                >
                  <Trash2 size={14} />
                </button>
              </div>
            ))
          )}
        </div>

        <div className="drawer-foot">
          <div
            style={{
              display: "flex",
              justifyContent: "space-between",
              alignItems: "baseline",
              marginBottom: 14,
            }}
          >
            <span style={{ color: C.muted, fontSize: 14 }}>Subtotal</span>
            <span className="price" style={{ fontSize: 21, color: C.text }}>
              {formatPrice(subtotal)}
            </span>
          </div>
          <button
            className="btn-grad btn-lg btn-block"
            disabled={items.length === 0 || syncing}
            onClick={onCheckout}
          >
            {loggedIn ? "Proceed to Checkout" : "Login to Checkout"}
          </button>
          <button
            className="btn-ghost btn-block"
            style={{ marginTop: 10, padding: 12 }}
            onClick={onClose}
          >
            Continue shopping
          </button>
          <p
            style={{
              fontSize: 11.5,
              color: C.dim,
              textAlign: "center",
              margin: "12px 0 0",
            }}
          >
            {loggedIn
              ? "Delivery details and payment on the next step"
              : "Your cart is saved — sign in to complete your order"}
          </p>
        </div>
      </aside>
    </div>
  );
}

/* ---------- Buttons ---------- */
function Btn({
  children,
  solid,
  href = "#",
  size = "md",
  style,
  onClick,
}: {
  children: React.ReactNode;
  solid?: boolean;
  href?: string;
  size?: "sm" | "md" | "lg";
  style?: React.CSSProperties;
  onClick?: () => void;
}) {
  const pad =
    size === "sm" ? "8px 16px" : size === "lg" ? "14px 28px" : "11px 22px";
  const fs = size === "sm" ? 13 : size === "lg" ? 15.5 : 14;
  return (
    <a
      href={href}
      onClick={(e) => {
        if (onClick) {
          e.preventDefault();
          onClick();
        }
      }}
      className={solid ? "btn-grad" : "btn-ghost"}
      style={{
        padding: pad,
        fontSize: fs,
        borderRadius: 999,
        textDecoration: "none",
        ...style,
      }}
    >
      {children}
    </a>
  );
}

/* ---------- Product Card ---------- */
function ProductCard({
  product,
  onSave,
  onBid,
  onOpen,
  recommendationReason,
  saved = false,
}: {
  product: ApiProduct;
  saved?: boolean;
  onSave: () => void;
  onBuy: () => void;
  onBid?: () => void;
  onOpen?: (rect: DOMRect | null) => void;
  onAddToCart?: (btn: HTMLElement) => void;
  recommendationReason?: string;
}) {
  const img = product.images?.[0] || FALLBACK_IMG;
  const img2 = product.images?.[1];
  const isAuction = !!product.is_auction;
  const price = isAuction ? product.current_bid || product.price : product.price;
  const openFrom = (el: HTMLElement) => onOpen?.(flyRectFrom(el));

  return (
    <div
      className="pcard"
      data-fly-root
      onClick={(e) => openFrom(e.currentTarget)}
      onPointerMove={(e) => {
        if (reducedMotionQuery()) return;
        const rect = e.currentTarget.getBoundingClientRect();
        const x = (e.clientX - rect.left) / rect.width;
        const y = (e.clientY - rect.top) / rect.height;
        e.currentTarget.style.setProperty("--spot-x", `${x * 100}%`);
        e.currentTarget.style.setProperty("--spot-y", `${y * 100}%`);
        e.currentTarget.style.setProperty("--tilt-x", `${(0.5 - y) * 4}deg`);
        e.currentTarget.style.setProperty("--tilt-y", `${(x - 0.5) * 5}deg`);
      }}
      onPointerLeave={(e) => {
        e.currentTarget.style.setProperty("--tilt-x", "0deg");
        e.currentTarget.style.setProperty("--tilt-y", "0deg");
      }}
    >
      <div className="pcard-in">
        <div className={`pcard-media${img2 ? " has-alt" : ""}`} data-fly-box>
          <img
            className="pimg"
            src={img}
            alt={product.title}
            loading="lazy"
            onError={(e) => {
              (e.target as HTMLImageElement).src = FALLBACK_IMG;
            }}
          />
          {img2 && <img className="pimg pimg-2" src={img2} alt="" loading="lazy" />}

          {recommendationReason && (
            <span className="recommendation-chip" title="Why this product was recommended">
              <Sparkles size={11} /> {recommendationReason}
            </span>
          )}

          {product.condition && (
            <span
              className="badge badge-dark"
              style={{ position: "absolute", top: 10, left: 10 }}
            >
              {displayCondition(product.condition)}
            </span>
          )}
          {isAuction && (
            <span
              className="badge badge-live"
              style={{
                position: "absolute",
                top: 10,
                left: product.condition ? 86 : 10,
              }}
            >
              <span className="live-dot" />
              LIVE
            </span>
          )}

        </div>

        <div className="pcard-body">
          <div className="pcard-price-row">
            <span className="price pcard-price">{formatPrice(price)}</span>
            <button
              className={`pcard-fav${saved ? " saved" : ""}`}
              aria-label={saved ? "Remove from wishlist" : "Save to wishlist"}
              aria-pressed={saved}
              onClick={(e) => {
                e.stopPropagation();
                onSave();
              }}
            >
              <Heart size={16} fill={saved ? "currentColor" : "none"} />
            </button>
          </div>
          {product.old_price && !isAuction && product.old_price > price && (
            <div className="pcard-old-price">{formatPrice(product.old_price)}</div>
          )}
          <h4 className="ptitle">{product.title}</h4>
          <div className="pcard-meta">
            <span className="pcard-loc">
              <MapPin size={12} /> {product.location || "Pakistan"}
            </span>
            {product.created_at && (
              <span className="pcard-time">
                {(() => {
                  const d = Date.now() - new Date(product.created_at).getTime();
                  const days = Math.floor(d / 86400000);
                  if (days < 1) return "Today";
                  if (days === 1) return "1 day ago";
                  if (days < 7) return `${days} days ago`;
                  if (days < 30) return `${Math.floor(days / 7)} week${days >= 14 ? "s" : ""} ago`;
                  return `${Math.floor(days / 30)} month${days >= 60 ? "s" : ""} ago`;
                })()}
              </span>
            )}
          </div>
          {isAuction && (
            <button
              className="btn-grad btn-block"
              style={{ padding: 10, fontSize: 13, marginTop: 10 }}
              onClick={(e) => {
                e.stopPropagation();
                onBid?.();
              }}
            >
              Place Bid <Gavel size={13} />
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

/* ---------- Skeleton ---------- */
function SkeletonCard() {
  return (
    <div className="skel-card">
      <div className="skel" style={{ height: 200 }} />
      <div style={{ padding: 16 }}>
        <div
          className="skel"
          style={{ height: 12, width: "40%", borderRadius: 6, marginBottom: 12 }}
        />
        <div
          className="skel"
          style={{ height: 16, width: "88%", borderRadius: 6, marginBottom: 9 }}
        />
        <div
          className="skel"
          style={{ height: 16, width: "56%", borderRadius: 6, marginBottom: 16 }}
        />
        <div className="skel" style={{ height: 38, borderRadius: 12 }} />
      </div>
    </div>
  );
}

/* ---------- Section heading ---------- */
function SectionHead({
  eyebrow,
  title,
  icon,
  right,
}: {
  eyebrow?: string;
  title: React.ReactNode;
  icon?: React.ReactNode;
  right?: React.ReactNode;
}) {
  return (
    <Reveal>
      <div
        className="section-head"
        style={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "flex-end",
          marginBottom: 22,
          gap: 12,
          flexWrap: "wrap",
        }}
      >
        <div className="section-head-text">
          {eyebrow && <div className="eyebrow section-head-eyebrow">{eyebrow}</div>}
          <h2 className="h2 section-head-title">
            {icon}
            {title}
          </h2>
        </div>
        {right && <div className="section-head-right">{right}</div>}
      </div>
    </Reveal>
  );
}

/* ---------- Global CSS — Product-First E-Commerce Redesign ---------- */
const GLOBAL_CSS = `
.selbuy-root{
  --ease-pop:cubic-bezier(0.34,1.56,0.64,1);
  --ease-exit:cubic-bezier(0.36,0,0.66,-0.56);
  --ease-out:cubic-bezier(0.16,1,0.3,1);
  --red:#EF4444;--gold:#D97706;--green:#10B981;--orange:#F97316;
  --accent-grad:linear-gradient(135deg,#4F46E5 0%,#7C3AED 55%,#A855F7 100%);
  font-family:'Inter',sans-serif;
  -webkit-font-smoothing:antialiased;
}
.selbuy-root[data-theme="light"]{
  --bg:#FFFFFF;--bg2:#FFFFFF;--card:#FFFFFF;--card2:#FAFAFB;
  --border:rgba(15,23,42,.08);--borderH:rgba(79,70,229,.45);
  --text:#0F172A;--muted:#475569;--dim:#94A3B8;
  --accent:#4F46E5;--cyan:#0891B2;--price:#1E3A8A;
  --on-accent:#FFFFFF; /* text/icon colour on top of --accent / --accent-grad */
  --tint:rgba(79,70,229,.07);--glass:rgba(255,255,255,.85);--glass-strong:rgba(255,255,255,.96);
  --shadow-sm:0 1px 2px rgba(15,23,42,.04),0 8px 24px rgba(15,23,42,.06);
  --shadow-lg:0 20px 50px rgba(15,23,42,.12);
  --skel:#E2E8F0;--skel-shine:rgba(255,255,255,.75);
  --nfg:#0F172A;--nbg:rgba(255,255,255,.92);
  --accent-grad:linear-gradient(135deg,#4F46E5 0%,#7C3AED 55%,#A855F7 100%);
}
.selbuy-root[data-theme="dark"],.scope-ink{
  --bg:#0B0B0F;--bg2:#111116;--card:#16161D;--card2:#1C1C24;
  --border:rgba(255,255,255,.08);--borderH:rgba(255,255,255,.18);
  --text:#F5F5F7;--muted:#A1A1AA;--dim:#71717A;
  --accent:#FFFFFF;--cyan:#A1A1AA;--price:#FFFFFF;
  --on-accent:#0B0B0F; /* accent is white in dark mode, so text on it must be dark */
  --tint:rgba(255,255,255,.06);--glass:rgba(11,11,15,.88);--glass-strong:rgba(22,22,29,.96);
  --shadow-sm:0 1px 2px rgba(0,0,0,.4),0 8px 24px rgba(0,0,0,.35);
  --shadow-lg:0 24px 64px rgba(0,0,0,.6);
  --skel:#1C1C24;--skel-shine:rgba(255,255,255,.05);
  --nfg:#F5F5F7;--nbg:rgba(11,11,15,.92);
  --accent-grad:linear-gradient(135deg,#FFFFFF 0%,#E4E4E7 100%);
}
.scope-ink{color:var(--text)}

.selbuy-root.theming,.selbuy-root.theming *,.selbuy-root.theming *::before,.selbuy-root.theming *::after{
  transition:background-color .4s ease,color .4s ease,border-color .4s ease,fill .4s ease,stroke .4s ease,box-shadow .4s ease !important;
}

.selbuy-root *{box-sizing:border-box}
.selbuy-root a{text-decoration:none;color:inherit}
.selbuy-root img{display:block;max-width:100%}
.selbuy-root input,.selbuy-root select,.selbuy-root button{font-family:inherit}
.selbuy-root ::selection{background:rgba(79,70,229,.25)}
.selbuy-root video{object-fit:cover}
.selbuy-root .hide-scroll::-webkit-scrollbar{display:none}
.selbuy-root .hide-scroll{-ms-overflow-style:none;scrollbar-width:none}
.selbuy-root button:focus-visible,.selbuy-root a:focus-visible,.selbuy-root input:focus-visible,.selbuy-root select:focus-visible{
  outline:2px solid var(--accent);outline-offset:2px;
}
.selbuy-root select option{background:#fff;color:#0F172A}

@keyframes sb-fade{from{opacity:0}to{opacity:1}}
@keyframes sb-menu{from{opacity:0;transform:translateY(-8px) scale(.96)}to{opacity:1;transform:none}}
@keyframes sb-menu-item{from{opacity:0;transform:translateX(8px)}to{opacity:1;transform:none}}
@keyframes sb-pop{from{opacity:0;transform:translateY(12px) scale(.96)}to{opacity:1;transform:none}}
@keyframes sb-rise{from{opacity:0;transform:translateY(22px)}to{opacity:1;transform:none}}
@keyframes sb-spin{to{transform:rotate(360deg)}}
@keyframes sb-ticker{from{transform:translateX(0)}to{transform:translateX(-50%)}}
@keyframes sb-shimmer{to{transform:translateX(100%)}}
@keyframes sb-pulse{0%{box-shadow:0 0 0 0 rgba(255,255,255,.55)}70%{box-shadow:0 0 0 8px rgba(255,255,255,0)}100%{box-shadow:0 0 0 0 rgba(255,255,255,0)}}
@keyframes sb-pulse-red{0%{box-shadow:0 0 0 0 rgba(239,68,68,.55)}70%{box-shadow:0 0 0 9px rgba(239,68,68,0)}100%{box-shadow:0 0 0 0 rgba(239,68,68,0)}}
@keyframes sb-float{0%,100%{transform:translateY(0) rotate(var(--rot,0deg))}50%{transform:translateY(-10px) rotate(var(--rot,0deg))}}
@keyframes sb-float-a{0%,100%{transform:translate3d(0,0,0)}50%{transform:translate3d(24px,18px,0)}}
@keyframes sb-float-b{0%,100%{transform:translate3d(0,0,0)}50%{transform:translate3d(-28px,-14px,0)}}
@keyframes sb-shake{0%{transform:rotate(0) scale(1)}20%{transform:rotate(-12deg) scale(1.18)}40%{transform:rotate(10deg) scale(1.18)}60%{transform:rotate(-6deg) scale(1.08)}80%{transform:rotate(3deg)}100%{transform:rotate(0) scale(1)}}
@keyframes sb-badge{from{transform:scale(0)}to{transform:scale(1)}}
@keyframes sb-dissolve{0%{opacity:0;transform:scale(1.04) translateY(8px);filter:blur(4px)}100%{opacity:1;transform:none;filter:none}}
@keyframes sb-wipe-in{0%{clip-path:inset(0 100% 0 0);opacity:.6}100%{clip-path:inset(0 0 0 0);opacity:1}}
@keyframes sb-fade-slide{0%{opacity:0;transform:translateX(28px)}100%{opacity:1;transform:none}}
@keyframes sb-scale-in{0%{opacity:0;transform:scale(.88)}100%{opacity:1;transform:scale(1)}}
@keyframes sb-stop-motion{0%,8%{opacity:0;transform:translateY(12px) scale(.94)}10%,100%{opacity:1;transform:none}}
@keyframes sb-marquee{from{transform:translateX(0)}to{transform:translateX(-50%)}}
@keyframes sb-card-orbit{0%{transform:translateY(0) rotate(-2deg)}50%{transform:translateY(-12px) rotate(2deg)}100%{transform:translateY(0) rotate(-2deg)}}
@keyframes sb-glow-pulse{0%,100%{opacity:.45}50%{opacity:.85}}
@keyframes sb-crossfade{0%{opacity:0}15%{opacity:1}80%{opacity:1}100%{opacity:0}}
@keyframes sb-progress{from{transform:scaleX(0)}to{transform:scaleX(1)}}

.reveal{height:100%;opacity:0;transform:translateY(18px);transition:opacity .55s var(--ease-out),transform .65s var(--ease-out)}
.reveal.in{opacity:1;transform:none}

.h2{font-family:'Plus Jakarta Sans',sans-serif;font-weight:800;letter-spacing:-0.025em;font-size:clamp(22px,2.6vw,28px);margin:0;color:var(--text);display:flex;align-items:center;gap:10px}
.eyebrow{font-size:11px;font-weight:700;letter-spacing:.14em;text-transform:uppercase;color:var(--accent);margin-bottom:6px}
.selbuy-root[data-theme="light"] .h2,.selbuy-root[data-theme="light"] .section-head-title{color:#0F172A}
.selbuy-root[data-theme="light"] .eyebrow{color:#4F46E5}
.selbuy-root[data-theme="light"] .ptitle{color:#0F172A}
.selbuy-root[data-theme="light"] .pcard-price{color:#0F172A!important}
.selbuy-root[data-theme="light"] .pcard-meta,.selbuy-root[data-theme="light"] .pcard-loc{color:#475569}
.selbuy-root[data-theme="light"] .pcard-time{color:#64748B}

/* Section heading entrance animations */
.section-head-eyebrow{opacity:0;transform:translateY(10px);transition:opacity .5s var(--ease-out),transform .55s var(--ease-out)}
.section-head-title{opacity:0;transform:translateY(14px);transition:opacity .55s var(--ease-out) .08s,transform .65s var(--ease-out) .08s}
.section-head-right{opacity:0;transform:translateY(10px);transition:opacity .5s var(--ease-out) .14s,transform .55s var(--ease-out) .14s}
.reveal.in .section-head-eyebrow,.reveal.in .section-head-title,.reveal.in .section-head-right{opacity:1;transform:none}
@keyframes sb-heading-in{0%{opacity:0;transform:translateY(16px) scale(.98);filter:blur(3px)}100%{opacity:1;transform:none;filter:none}}
.reveal.in .section-head-title{animation:sb-heading-in .7s var(--ease-out) both}
.price{font-family:'Plus Jakarta Sans',sans-serif;font-weight:800;letter-spacing:-0.02em;font-variant-numeric:tabular-nums}
.grad-text{background:linear-gradient(120deg,#818CF8 0%,#A78BFA 50%,#F472B6 100%);-webkit-background-clip:text;background-clip:text;color:transparent}

.btn-grad{border:none;border-radius:999px;background:var(--accent-grad);color:var(--on-accent);font-weight:700;cursor:pointer;display:inline-flex;align-items:center;justify-content:center;gap:7px;box-shadow:0 4px 16px rgba(0,0,0,.25);transition:transform .3s var(--ease-pop),opacity .2s,box-shadow .3s ease}
.selbuy-root .btn-grad,.selbuy-root a.btn-grad,.selbuy-root a.btn-grad:hover{color:var(--on-accent)}
.btn-grad:hover{transform:translateY(-2px);box-shadow:0 8px 24px rgba(0,0,0,.35)}
.btn-grad:active{transform:scale(.97)}
.btn-grad:disabled{opacity:.5;cursor:not-allowed;transform:none}
.selbuy-root[data-theme="light"] .btn-grad{color:var(--on-accent);box-shadow:0 6px 18px rgba(79,70,229,.28)}
.selbuy-root[data-theme="light"] .btn-grad:hover{box-shadow:0 10px 26px rgba(79,70,229,.38)}
.btn-ghost{border:1px solid var(--border);background:var(--card);color:var(--muted);font-weight:600;cursor:pointer;display:inline-flex;align-items:center;justify-content:center;gap:8px;transition:transform .3s var(--ease-pop),color .2s,border-color .2s,background-color .2s}
.btn-ghost:hover{color:var(--accent);border-color:var(--borderH);transform:translateY(-1px)}
.btn-lg{padding:14px 20px;font-size:15px;border-radius:14px}
.btn-block{width:100%}

.atc{position:relative;overflow:hidden;border:none;border-radius:12px;padding:12px 16px;min-width:130px;background:var(--accent-grad);color:var(--on-accent);font-weight:700;font-size:14px;cursor:pointer;display:inline-flex;align-items:center;justify-content:center;box-shadow:0 6px 18px rgba(79,70,229,.25);transition:transform .3s var(--ease-pop)}
.atc:active{transform:scale(.96)}
.atc-compact{flex:1;min-width:0;padding:9px 11px;font-size:12.5px;border-radius:11px}
.atc-block{width:100%}
.atc-secondary{background:var(--tint);color:var(--accent);border:1px solid var(--borderH);box-shadow:none}
.atc-label{display:inline-flex;align-items:center;gap:6px;transition:opacity .2s,transform .3s var(--ease-pop)}
.atc-spin,.atc-check{position:absolute;inset:0;display:flex;align-items:center;justify-content:center;opacity:0;transform:scale(.4)}
.atc-spin i{width:16px;height:16px;border-radius:50%;border:2.5px solid currentColor;border-top-color:transparent;animation:sb-spin .7s linear infinite}
.atc-check{color:var(--on-accent)}
.atc-ok{position:absolute;inset:0;background:var(--green);opacity:0;transition:opacity .25s}
.atc.is-loading .atc-label{opacity:0;transform:translateY(-8px)}
.atc.is-loading .atc-spin{opacity:1;transform:scale(1);transition:opacity .2s,transform .35s var(--ease-pop)}
.atc.is-success .atc-label{opacity:0;transform:translateY(8px)}
.atc.is-success .atc-ok{opacity:1}
.atc.is-success .atc-check{opacity:1;transform:scale(1);transition:opacity .2s,transform .45s var(--ease-pop)}

.badge{font-size:10px;font-weight:700;padding:4px 9px;border-radius:7px;display:inline-flex;align-items:center;gap:4px;letter-spacing:.02em}
.badge-dark{background:rgba(15,23,42,.7);color:#fff;backdrop-filter:blur(6px);-webkit-backdrop-filter:blur(6px)}
.badge-live{background:#EF4444;color:#fff}
.badge-orange{background:#F97316;color:#fff;font-size:11px}
.live-dot{width:5px;height:5px;border-radius:50%;background:#fff;animation:sb-pulse 1.3s infinite}

/* Product card — clean e-commerce */
.pcard{position:relative;height:100%;border-radius:16px;cursor:pointer;transition:transform .35s var(--ease-out);will-change:transform,opacity}
.pcard{--spot-x:50%;--spot-y:50%;--tilt-x:0deg;--tilt-y:0deg}
.pcard:hover{filter:brightness(1.02)}
.pcard::before{content:"";position:absolute;inset:0;border-radius:16px;box-shadow:var(--shadow-lg);opacity:0;transition:opacity .35s ease;pointer-events:none}
.pcard::after{content:"";position:absolute;inset:0;border-radius:16px;border:1px solid var(--borderH);opacity:0;transition:opacity .25s ease;pointer-events:none;z-index:3}
.pcard:hover::before,.pcard:focus-within::before{opacity:1}
.pcard:hover::after,.pcard:focus-within::after{opacity:1}
.pcard-in{position:relative;height:100%;display:flex;flex-direction:column;background:var(--card);border:1px solid var(--border);border-radius:16px;overflow:hidden;box-shadow:var(--shadow-sm);transition:transform .25s var(--ease-out),box-shadow .35s ease}
.pcard-in::before{content:"";position:absolute;inset:0;z-index:2;pointer-events:none;opacity:0;background:radial-gradient(circle 140px at var(--spot-x) var(--spot-y),rgba(255,255,255,.12),transparent 70%);transition:opacity .2s ease}
.pcard:hover .pcard-in::before{opacity:1}
.pcard:hover .pcard-in{transform:translateY(-4px);box-shadow:var(--shadow-lg)}
.pcard-media{position:relative;aspect-ratio:1/1;min-height:200px;overflow:hidden;background:#F4F4F5;flex-shrink:0;display:flex;align-items:center;justify-content:center}
.pcard-media::after{content:"";position:absolute;inset:0;background:linear-gradient(180deg,transparent 72%,rgba(0,0,0,.1) 100%);opacity:1;pointer-events:none;z-index:1}
.pimg{max-width:100%;max-height:100%;width:auto;height:auto;object-fit:contain;object-position:center center;padding:16px;margin:auto;display:block;transition:transform .55s var(--ease-out),opacity .3s}
.pcard:hover .pimg{transform:scale(1.04)}
.pimg-2{position:absolute;inset:0;margin:auto;max-width:100%;max-height:100%;width:auto;height:auto;opacity:0;padding:16px;object-fit:contain;object-position:center center;transition:opacity .35s ease}
.pcard:hover .pimg-2{opacity:1}
/* second image present: fully hide the first one on hover so they never overlap */
.pcard-media.has-alt .pimg:not(.pimg-2){transition:transform .7s var(--ease-out),opacity .3s ease}
.pcard:hover .pcard-media.has-alt .pimg:not(.pimg-2){opacity:0}
.selbuy-root[data-theme="dark"] .pcard-media{background:#14141A}
.selbuy-root[data-theme="light"] .pcard-media{background:#F4F4F5}
/* One card structure everywhere */
.product-grid .pcard{height:100%}
.product-grid .pcard-in{min-height:100%}
.pcard-body .ptitle{font-size:14.5px;font-weight:600;line-height:1.35;margin:0 0 6px;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden;color:var(--text)}

.recommendation-chip{
  position:absolute;z-index:5;top:10px;right:10px;max-width:calc(100% - 20px);
  display:inline-flex;align-items:center;gap:4px;padding:5px 9px;border-radius:999px;
  background:rgba(15,23,42,.8);color:#fff;border:1px solid rgba(255,255,255,.15);
  backdrop-filter:blur(10px);-webkit-backdrop-filter:blur(10px);
  font-size:9.5px;font-weight:700;letter-spacing:.01em;
  box-shadow:0 6px 16px rgba(0,0,0,.15);transform:translateY(-4px);opacity:0;
  transition:opacity .2s ease,transform .3s var(--ease-pop);
}
.pcard:hover .recommendation-chip,.pcard:focus-within .recommendation-chip{opacity:1;transform:translateY(0)}
.market-activity{
  position:absolute;z-index:4;bottom:10px;right:10px;
  display:inline-flex;align-items:center;gap:5px;padding:4px 8px;border-radius:999px;
  background:rgba(15,23,42,.65);color:#fff;font-size:10px;font-weight:600;
  backdrop-filter:blur(8px);-webkit-backdrop-filter:blur(8px);
}
.market-activity-dot{width:5px;height:5px;border-radius:50%;background:#22C55E;animation:sb-pulse 1.5s infinite}
.pcard-fav.saved{color:#EF4444}
.wish-toast{position:fixed;left:50%;bottom:28px;transform:translateX(-50%);z-index:200;background:#111827;color:#fff;padding:11px 18px;border-radius:999px;font-size:13.5px;font-weight:500;box-shadow:0 12px 30px rgba(0,0,0,.25);display:flex;align-items:center;gap:10px;animation:wishToastIn .25s ease-out}
.wish-toast a{color:#c4b5fd;font-weight:600;text-decoration:none}
@keyframes wishToastIn{from{opacity:0;transform:translate(-50%,10px)}to{opacity:1;transform:translate(-50%,0)}}
.pcard-body{padding:16px 16px 18px;display:flex;flex-direction:column;flex:1;gap:4px}
.ptitle{font-size:14px;font-weight:600;color:var(--text);margin:0 0 8px;line-height:1.35;
  display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden}

.skel-card{background:var(--card);border:1px solid var(--border);border-radius:18px;overflow:hidden}
.skel{background:linear-gradient(90deg,var(--skel) 25%,var(--skel-shine) 50%,var(--skel) 75%);background-size:200% 100%;animation:sb-shimmer 1.4s infinite;border-radius:8px}

/* Navbar */
.hdr{position:sticky;top:0;z-index:100;transition:box-shadow .3s,background .3s,border-color .3s;backdrop-filter:blur(16px);-webkit-backdrop-filter:blur(16px);border-bottom:1px solid transparent}
.hdr.scrolled{box-shadow:0 4px 24px rgba(0,0,0,.25);border-bottom-color:var(--border);background:var(--glass)!important}
.selbuy-root[data-theme="dark"] .hdr{background:rgba(11,11,15,.85)}
.selbuy-root[data-theme="light"] .hdr{background:rgba(255,255,255,.92)}
.selbuy-root[data-theme="light"] .hdr.scrolled{box-shadow:0 4px 24px rgba(15,23,42,.08)}
.hdr-bg{position:absolute;inset:0;background:var(--nbg);backdrop-filter:blur(16px);-webkit-backdrop-filter:blur(16px);border-bottom:1px solid var(--border)}
.hdr-nav{position:relative;max-width:none;margin:0;padding:0 clamp(14px,2vw,28px);height:64px;display:flex;align-items:center;gap:12px}
.nav-ico{width:40px;height:40px;border-radius:12px;border:none;background:transparent;color:var(--nfg);display:inline-flex;align-items:center;justify-content:center;cursor:pointer;transition:background .2s,color .2s}
.nav-ico:hover{background:var(--tint);color:var(--accent)}
.nav-link{font-size:13.5px;font-weight:500;color:var(--muted);transition:color .2s}
.nav-link:hover{color:var(--accent)}
.nav-cats{position:relative}
.cat-menu{position:absolute;top:calc(100% + 8px);left:0;width:520px;background:var(--card);border:1px solid var(--border);border-radius:16px;box-shadow:var(--shadow-lg);display:flex;overflow:hidden;z-index:50;animation:sb-pop .25s var(--ease-pop) both}
.cat-menu{max-height:calc(100vh - 90px)}
.listing-layout{display:grid;grid-template-columns:260px minmax(0,1fr);gap:24px;align-items:start}
.listing-side{position:sticky;top:84px;background:var(--card);border:1px solid var(--border);border-radius:16px;box-shadow:var(--shadow-sm);overflow:hidden;max-height:calc(100vh - 100px);overflow-y:auto;scrollbar-width:thin}
.listing-side h4{margin:0 0 12px;font-size:14px;font-weight:700;color:var(--text)}
.listing-sec{padding:18px 18px;border-top:1px solid var(--border)}
.listing-opt{display:flex;align-items:center;gap:10px;padding:5px 0;font-size:13.5px;color:var(--muted);cursor:pointer}
.listing-opt input{width:16px;height:16px;accent-color:var(--accent);cursor:pointer}
.listing-input{width:100%;height:42px;border-radius:10px;border:1px solid var(--border);background:var(--bg);color:var(--text);padding:0 12px;font-size:13.5px;outline:none}
.listing-input:focus{border-color:var(--accent)}
.listing-list{display:flex;flex-direction:column;gap:12px}
.listing-row{display:flex;gap:16px;align-items:center;background:var(--card);border:1px solid var(--border);border-radius:16px;padding:12px;box-shadow:var(--shadow-sm);cursor:pointer;transition:border-color .2s,transform .2s}
.listing-row:hover{border-color:var(--accent);transform:translateY(-1px)}
.view-toggle{display:inline-flex;border:1px solid var(--border);border-radius:12px;overflow:hidden;background:var(--card)}
.view-toggle button{width:44px;height:42px;border:none;background:transparent;color:var(--muted);display:grid;place-items:center;cursor:pointer}
.view-toggle button.on{background:var(--accent);color:var(--on-accent)}
@media(max-width:900px){.listing-layout{grid-template-columns:1fr}.listing-side{position:static;max-height:none}}
.cat-menu > div{overflow-y:auto;overscroll-behavior:contain;scrollbar-width:thin}
.cat-menu > div::-webkit-scrollbar{width:6px}
.cat-menu > div::-webkit-scrollbar-thumb{background:var(--border);border-radius:6px}
.cart-badge{position:absolute;top:2px;right:2px;min-width:18px;height:18px;padding:0 5px;border-radius:999px;background:#EF4444;color:#fff;font-size:10px;font-weight:700;display:flex;align-items:center;justify-content:center;animation:sb-badge .35s var(--ease-pop)}
.cart-shake{animation:sb-shake .55s var(--ease-pop)}
.mobile-menu{padding:16px 20px 24px;border-top:1px solid var(--border);background:var(--card)}
.menu-btn{display:none!important}
.nav-search{flex:1;min-width:0;max-width:680px;display:flex;align-items:center;gap:8px;background:var(--card);border:1px solid var(--border);border-radius:999px;padding:4px 4px 4px 14px;margin-left:8px}
.nav-search input{flex:1;border:none;outline:none;background:transparent;color:var(--text);font-size:14px;padding:7px 0;min-width:0}
.nav-search{transition:background .2s,border-color .2s,box-shadow .2s}
.nav-search:focus-within{border-color:var(--accent);box-shadow:0 0 0 3px rgba(124,92,255,.22)}
.selbuy-root[data-theme="dark"] .nav-search{background:#3a3d45;border-color:#565a64}
.selbuy-root[data-theme="dark"] .nav-search:hover{background:#43474f;border-color:#666b76}
.selbuy-root[data-theme="dark"] .nav-search:focus-within{background:#43474f;border-color:var(--accent)}
.selbuy-root[data-theme="dark"] .nav-search input{color:#f1f2f4}
.selbuy-root[data-theme="dark"] .nav-search input::placeholder{color:#b4b8c0}
.selbuy-root[data-theme="light"] .nav-search{background:#eef0f3;border-color:#d5d9e0}
.selbuy-root[data-theme="light"] .nav-search:hover{background:#e6e9ee}
.selbuy-root[data-theme="light"] .nav-search:focus-within{background:#fff}
.nav-search-btn{width:34px;height:34px;border-radius:999px;border:none;display:inline-flex;align-items:center;justify-content:center;cursor:pointer;flex-shrink:0;padding:0}
@media(max-width:1200px){.nav-links{display:none!important}}
@media(max-width:900px){
  .hdr-nav{flex-wrap:wrap;height:auto;padding-top:10px;padding-bottom:10px;row-gap:10px}
  .nav-search{order:10;flex-basis:100%;max-width:none;margin-left:0}
}
@media(max-width:900px){
  .nav-links,.nav-cats,.hide-sm,.sell-btn{display:none!important}
  .menu-btn{display:inline-flex!important}
  .hero-grid{grid-template-columns:1fr!important;gap:28px!important}
  .hero-stage{max-width:380px}
}
@media(max-width:640px){
  .hero-orbit{display:none!important}
  .hero-stage-frame{aspect-ratio:1/1}
}

/* Hero — compact e-commerce style */
.hero{position:relative;overflow:hidden;background:var(--bg2)}
.hero-media{position:absolute;inset:0;opacity:.18;pointer-events:none}
.hero-overlay{position:absolute;inset:0;background:linear-gradient(180deg,var(--bg) 0%,transparent 40%,var(--bg) 100%);pointer-events:none}
.selbuy-root[data-theme="dark"] .hero{background:linear-gradient(165deg,#0A0E1A 0%,#12182B 45%,#0A0E1A 100%)}
.selbuy-root[data-theme="light"] .hero{background:#FFFFFF}
.hero-pill{display:inline-flex;align-items:center;gap:8px;padding:6px 14px;border-radius:999px;font-size:12px;font-weight:700;letter-spacing:.04em;text-transform:uppercase;margin-bottom:18px;
  background:var(--tint);color:var(--accent);border:1px solid var(--borderH)}
.hero-pill i{width:6px;height:6px;border-radius:50%;background:var(--accent);animation:sb-pulse 1.6s infinite}
.hero-cta{padding:13px 26px;border-radius:999px;font-size:14.5px;font-weight:700;border:none;cursor:pointer;display:inline-flex;align-items:center;gap:8px;transition:transform .3s var(--ease-pop),box-shadow .3s}
.hero-cta.glow-pulse{background:var(--accent-grad);color:var(--on-accent);box-shadow:0 8px 24px rgba(79,70,229,.35)}
.hero-cta.glow-pulse:hover{transform:translateY(-2px);box-shadow:0 12px 32px rgba(79,70,229,.45)}
.search-bar{display:flex;align-items:center;gap:10px;width:100%;max-width:620px;padding:6px 8px 6px 16px;border-radius:16px;background:var(--card);border:1.5px solid var(--border);box-shadow:var(--shadow-sm);transition:border-color .25s,box-shadow .25s}
.search-bar.focus{border-color:var(--borderH);box-shadow:0 0 0 4px var(--tint),var(--shadow-sm)}
.cat-chip{display:inline-flex;align-items:center;gap:6px;padding:9px 16px;border-radius:999px;font-size:13px;font-weight:600;color:var(--muted);background:var(--card);border:1px solid var(--border);cursor:pointer;transition:all .2s;white-space:nowrap}
.cat-chip:hover,.cat-chip.active{color:var(--text);border-color:var(--borderH);background:var(--tint);transform:translateY(-1px)}
.selbuy-root[data-theme="dark"] .cat-chip.active{background:rgba(255,255,255,.1);border-color:rgba(255,255,255,.25);color:#fff}
.product-grid{display:flex;flex-wrap:wrap;justify-content:flex-start;align-items:stretch;gap:18px;width:100%;max-width:none;margin:0}
/* same side spacing as the full-width navbar, so the logo and the content line up */
.page-wide{width:100%;max-width:none;margin:0;padding:0 clamp(14px,2vw,28px)}
.product-grid > .reveal,.product-grid > .pcard,.product-grid > .skel-card{flex:0 1 calc(25% - 14px);max-width:300px;min-width:200px;width:100%}
@media(max-width:1100px){.product-grid > .reveal,.product-grid > .pcard,.product-grid > .skel-card{flex:0 1 calc(33.333% - 12px);max-width:280px}}
@media(max-width:720px){.product-grid{gap:12px}.product-grid > .reveal,.product-grid > .pcard,.product-grid > .skel-card{flex:0 1 calc(50% - 6px);min-width:0;max-width:none}}
.flash-deals-grid{display:flex!important;flex-wrap:wrap;justify-content:center;align-items:stretch;gap:18px;max-width:1280px;margin:0 auto;width:100%}
.flash-deals-grid .reveal{flex:0 1 calc(25% - 14px);max-width:300px;min-width:200px;width:100%;display:block}
.flash-deals-grid .pcard{width:100%;max-width:none}
.flash-deals-grid .pcard-in{height:100%}
.flash-deals-grid .reveal.in .pcard{animation:sb-deal-pop .65s var(--ease-pop) both}
@keyframes sb-deal-pop{0%{opacity:0;transform:translateY(22px) scale(.92)}100%{opacity:1;transform:none}}
@media(max-width:1100px){.flash-deals-grid .reveal{flex:0 1 calc(33.333% - 12px);max-width:280px}}
@media(max-width:720px){.flash-deals-grid{gap:12px}.flash-deals-grid .reveal{flex:0 1 calc(50% - 6px);min-width:0;max-width:none}}
.pcard-body{padding:12px 14px 14px!important;display:flex;flex-direction:column;gap:4px}
.pcard-price-row{display:flex;align-items:center;justify-content:space-between;gap:8px}
.pcard-price{font-size:17px!important;font-weight:800;color:var(--text)!important;letter-spacing:-0.02em}
.pcard-old-price{font-size:12px;color:var(--dim);text-decoration:line-through}
.pcard-fav{border:none;background:transparent;color:var(--dim);padding:4px;border-radius:8px;cursor:pointer;display:inline-flex;align-items:center;justify-content:center;transition:color .15s,background .15s}
.pcard-fav:hover{color:var(--red);background:rgba(239,68,68,.08)}
.ptitle{font-size:13.5px!important;margin:2px 0 4px!important;font-weight:500!important;color:var(--text)!important;line-height:1.35;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden}
.pcard-meta{display:flex;align-items:center;justify-content:space-between;gap:8px;font-size:12px;color:var(--muted);margin-top:2px}
.pcard-loc{display:inline-flex;align-items:center;gap:3px;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.pcard-time{flex-shrink:0;color:var(--dim);font-size:11.5px}
.pcard-media{aspect-ratio:1/1!important;min-height:180px}
/* Hero product stage — timeline / dissolve */
.hero-stage{position:relative;width:100%;max-width:460px;margin:0 auto}
.hero-stage-frame{
  position:relative;border-radius:24px;overflow:hidden;
  background:var(--card);border:1px solid var(--border);
  box-shadow:var(--shadow-lg),0 0 0 1px rgba(255,255,255,.04);
  aspect-ratio:4/5;isolation:isolate;
}
.hero-stage-frame::before{
  content:"";position:absolute;inset:0;z-index:3;pointer-events:none;
  background:linear-gradient(180deg,transparent 45%,rgba(0,0,0,.55) 100%);
}
.hero-stage-slide{
  position:absolute;inset:0;opacity:0;transition:opacity .7s ease,transform .9s var(--ease-out);
  transform:scale(1.04);
}
.hero-stage-slide.active{opacity:1;transform:scale(1);animation:sb-dissolve .7s var(--ease-out) both}
.hero-stage-slide img{width:100%;height:100%;object-fit:cover}
.hero-stage-meta{
  position:absolute;left:14px;right:14px;bottom:14px;z-index:4;
  padding:12px 14px;border-radius:14px;
  background:rgba(10,14,24,.72);backdrop-filter:blur(14px);-webkit-backdrop-filter:blur(14px);
  border:1px solid rgba(255,255,255,.1);color:#fff;
  animation:sb-fade-slide .5s var(--ease-out) both;
}
.hero-stage-progress{
  position:absolute;left:0;right:0;bottom:0;height:3px;z-index:5;background:rgba(255,255,255,.12);
}
.hero-stage-progress > i{
  display:block;height:100%;width:100%;transform-origin:left center;
  background:linear-gradient(90deg,#818CF8,#C084FC,#F472B6);
  animation:sb-progress 4s linear infinite;
}
.hero-stage-dots{display:flex;gap:6px;justify-content:center;margin-top:12px}
.hero-stage-dot{
  width:7px;height:7px;border-radius:999px;border:none;padding:0;cursor:pointer;
  background:var(--border);transition:width .25s,background .25s;
}
.hero-stage-dot.active{width:22px;background:var(--accent)}
.hero-orbit{
  position:absolute;width:88px;height:88px;border-radius:16px;overflow:hidden;
  border:2px solid var(--card);box-shadow:var(--shadow-md);background:var(--card);
  animation:sb-card-orbit 5s ease-in-out infinite;z-index:2;
}
.hero-orbit img{width:100%;height:100%;object-fit:cover}
.hero-orbit-1{top:-8px;right:-6px;--rot:6deg;animation-delay:0s}
.hero-orbit-2{bottom:40px;left:-18px;width:72px;height:72px;--rot:-8deg;animation-delay:.8s}
.hero-orbit-3{bottom:-6px;right:28px;width:64px;height:64px;--rot:4deg;animation-delay:1.4s}
.hero-ticker-wrap{
  margin-top:18px;overflow:hidden;mask-image:linear-gradient(90deg,transparent,black 8%,black 92%,transparent);
  -webkit-mask-image:linear-gradient(90deg,transparent,black 8%,black 92%,transparent);
}
.hero-ticker{
  display:flex;gap:12px;width:max-content;animation:sb-marquee 28s linear infinite;
}
.hero-ticker:hover{animation-play-state:paused}
.hero-ticker-card{
  width:120px;flex-shrink:0;border-radius:14px;overflow:hidden;
  background:var(--card);border:1px solid var(--border);box-shadow:var(--shadow-sm);
  transition:transform .25s var(--ease-pop);
}
.hero-ticker-card:hover{transform:translateY(-4px) scale(1.03)}
.hero-ticker-card img{width:100%;height:78px;object-fit:cover}
.hero-ticker-card span{
  display:block;padding:7px 8px;font-size:11px;font-weight:600;color:var(--text);
  white-space:nowrap;overflow:hidden;text-overflow:ellipsis;
}
.hero-stats{display:flex;gap:24px;flex-wrap:wrap;margin-top:8px}
.hero-stat strong{display:block;font-family:'Plus Jakarta Sans',sans-serif;font-weight:800;font-size:18px;color:var(--text)}
.hero-stat span{font-size:11.5px;color:var(--dim)}
.section-promo{padding:20px 22px;border-radius:16px;background:var(--card);border:1px solid var(--border);margin-bottom:24px;display:flex;align-items:center;justify-content:space-between;gap:16px;flex-wrap:wrap;position:relative;overflow:hidden;box-shadow:var(--shadow-sm)}
.section-promo h3{margin:0;font-size:16px;font-weight:700;color:var(--text)}
.section-promo p{margin:4px 0 0;font-size:13.5px;color:var(--muted);line-height:1.5;max-width:520px}
.selbuy-root[data-theme="dark"] .section-promo{background:var(--card2);border-color:rgba(255,255,255,.1)}
.selbuy-root[data-theme="dark"] .section-promo h3{color:#F5F5F7}
.selbuy-root[data-theme="dark"] .section-promo p{color:#A1A1AA}
.deal-ribbon{position:absolute;top:12px;left:-6px;z-index:6;background:linear-gradient(135deg,#F97316,#EA580C);color:#fff;font-size:10.5px;font-weight:800;padding:4px 10px 4px 12px;border-radius:0 6px 6px 0;box-shadow:2px 2px 8px rgba(249,115,22,.35)}
.deal-ribbon::before{content:"";position:absolute;left:0;bottom:-5px;border:3px solid transparent;border-top-color:#C2410C;border-right-color:#C2410C}

/* Section motion styles */
.sec-anim-fade .reveal.in{animation:sb-fade .55s var(--ease-out) both}
.sec-anim-dissolve .reveal.in{animation:sb-dissolve .65s var(--ease-out) both}
.sec-anim-wipe .reveal.in{animation:sb-wipe-in .7s var(--ease-out) both}
.sec-anim-slide .reveal.in{animation:sb-fade-slide .6s var(--ease-out) both}
.sec-anim-scale .reveal.in{animation:sb-scale-in .55s var(--ease-pop) both}
.sec-anim-stop .reveal.in{animation:sb-stop-motion .45s steps(4,end) both}
.deals-ticker-wrap{overflow:hidden;mask-image:linear-gradient(90deg,transparent,black 4%,black 96%,transparent);-webkit-mask-image:linear-gradient(90deg,transparent,black 4%,black 96%,transparent)}
.deals-ticker{display:flex;gap:16px;width:max-content;animation:sb-marquee 40s linear infinite;padding:6px 0 14px}
.deals-ticker:hover{animation-play-state:paused}
.deals-ticker > *{width:248px;flex-shrink:0}

/* Shopping journey */
.shopping-journey{padding:36px 0;background:var(--bg)}
.shopping-journey-inner{max-width:1100px;margin:0 auto;padding:0 20px;display:grid;grid-template-columns:repeat(3,1fr);gap:16px}
@media(max-width:768px){.shopping-journey-inner{grid-template-columns:1fr}}
.journey-card{display:flex;align-items:flex-start;gap:14px;padding:18px 20px;border-radius:16px;background:var(--card);border:1px solid var(--border);box-shadow:var(--shadow-sm)}
.journey-number{font-family:'Plus Jakarta Sans',sans-serif;font-weight:800;font-size:20px;color:var(--accent);opacity:.5}
.journey-icon{width:40px;height:40px;border-radius:12px;background:var(--tint);color:var(--accent);display:flex;align-items:center;justify-content:center;flex-shrink:0}
.journey-card h3{margin:0 0 4px;font-size:15px;font-weight:700;color:var(--text)}
.journey-card p{margin:0;font-size:13px;color:var(--muted);line-height:1.5}

/* Dark section wrapper */
.ink-wrap{padding:52px 0;background:var(--bg2)}
.ink{padding:36px 0 44px}

/* Modal + Drawer */
.modal-root{position:fixed;inset:0;z-index:200;display:flex;align-items:center;justify-content:center;padding:20px;animation:sb-fade .2s ease}
.modal-root.closing{opacity:0;transition:opacity .2s}
.modal-tint{position:absolute;inset:0;background:rgba(0,0,0,.55);backdrop-filter:blur(8px);-webkit-backdrop-filter:blur(8px);transition:opacity .3s}
.modal-panel{position:relative;width:100%;max-width:920px;max-height:90vh;overflow:auto;background:var(--card);border-radius:24px;border:1px solid var(--border);box-shadow:var(--shadow-lg);display:grid;grid-template-columns:1.1fr 1fr;animation:sb-pop .3s var(--ease-pop) both}
@media(max-width:720px){.modal-panel{grid-template-columns:1fr}}
.modal-panel-tint{position:absolute;inset:0;pointer-events:none;border-radius:24px}
.modal-left{padding:24px;position:relative}
.modal-info{padding:24px 28px 28px;position:relative}
.modal-close{position:absolute;top:16px;right:16px;width:36px;height:36px;border-radius:10px;border:1px solid var(--border);background:var(--card);color:var(--muted);display:flex;align-items:center;justify-content:center;cursor:pointer}
.thumb{width:64px;height:64px;border-radius:10px;overflow:hidden;border:2px solid;padding:0;background:none;cursor:pointer;flex-shrink:0}
.drawer-root{position:fixed;inset:0;z-index:180;pointer-events:none}
.drawer-root.open{pointer-events:auto}
.drawer-backdrop{position:absolute;inset:0;background:rgba(0,0,0,.4);opacity:0;transition:opacity .3s}
.drawer-root.open .drawer-backdrop{opacity:1}
.drawer{position:absolute;top:0;right:0;width:100%;max-width:400px;height:100%;background:var(--card);border-left:1px solid var(--border);box-shadow:var(--shadow-lg);display:flex;flex-direction:column;transform:translateX(100%);transition:transform .35s var(--ease-out)}
.drawer-root.open .drawer{transform:none}
.drawer-head{padding:18px 20px;border-bottom:1px solid var(--border);display:flex;align-items:center;justify-content:space-between}
.drawer-head h3{margin:0;font-size:17px;font-weight:700}
.drawer-head span{font-weight:500;color:var(--dim);font-size:14px}
.drawer-body{flex:1;overflow:auto;padding:16px 20px}
.drawer-foot{padding:16px 20px 24px;border-top:1px solid var(--border)}
.cart-row{display:flex;gap:12px;padding:12px 0;border-bottom:1px solid var(--border)}
.cart-row img{width:64px;height:64px;border-radius:10px;object-fit:cover;background:var(--skel)}
.cart-title{font-size:13.5px;font-weight:600;color:var(--text);display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden}
.qty-btn{width:28px;height:28px;border-radius:8px;border:1px solid var(--border);background:var(--card);color:var(--muted);display:flex;align-items:center;justify-content:center;cursor:pointer}
.qty-btn:hover{border-color:var(--borderH);color:var(--accent)}
.qty-btn:disabled{opacity:.5;cursor:not-allowed}
.notice{padding:14px 18px;border-radius:14px;background:rgba(239,68,68,.08);border:1px solid rgba(239,68,68,.2);color:#EF4444;font-size:14px;margin-bottom:20px}
.animate-spin{animation:sb-spin .8s linear infinite}

/* ===== LOCO-STYLE LAYOUT ===== */
.loco-hero{position:relative;overflow:hidden;background:#0B0B0F;min-height:min(78vh,720px);display:flex;align-items:center}
.loco-hero-video-wrap{position:absolute;inset:0;z-index:0;overflow:hidden}
.loco-hero-video{width:100%;height:100%;object-fit:cover;transform:scale(1.08);filter:brightness(.45) saturate(1.05);animation:sb-kenburns 18s ease-in-out infinite alternate}
.loco-hero-video-overlay{position:absolute;inset:0;background:linear-gradient(105deg,rgba(8,8,12,.92) 0%,rgba(8,8,12,.75) 42%,rgba(8,8,12,.45) 100%)}
.loco-hero-inner{position:relative;z-index:2}
.loco-hero-glow{z-index:1}
/* Light mode: white hero (the dark video hero is kept for dark mode only) */
.selbuy-root[data-theme="light"] .loco-hero{background:#FFFFFF;border-bottom:1px solid var(--border)}
.selbuy-root[data-theme="light"] .loco-hero-video-wrap,.selbuy-root[data-theme="light"] .loco-hero-glow{display:none}
.selbuy-root[data-theme="light"] .loco-hero-kicker{color:#4F46E5}
.selbuy-root[data-theme="light"] .loco-hero-title{color:#0F172A}
.selbuy-root[data-theme="light"] .loco-hero-sub{color:#475569}
.selbuy-root[data-theme="light"] .loco-hero-loc{border-color:rgba(15,23,42,.12);background:#FFFFFF;color:#0F172A}
.selbuy-root[data-theme="light"] .loco-hero-loc select{color:#0F172A}
.selbuy-root[data-theme="light"] .loco-hero-meta{color:#64748B}
.selbuy-root[data-theme="light"] .loco-hero-meta .dot{background:#CBD5E1}
.selbuy-root[data-theme="light"] .loco-hero-visual{background:#F4F4F5;box-shadow:0 24px 60px rgba(15,23,42,.14)}
.selbuy-root[data-theme="light"] .loco-hero-thumb{background:#F4F4F5}
.selbuy-root[data-theme="light"] .loco-hero-thumb:hover,.selbuy-root[data-theme="light"] .loco-hero-thumb.active{border-color:#4F46E5}
.loco-hero-inner{max-width:1280px;margin:0 auto;padding:48px 24px 56px;display:grid;grid-template-columns:1.05fr 0.95fr;gap:40px;align-items:center;width:100%}
@media(max-width:900px){.loco-hero-inner{grid-template-columns:1fr;padding:36px 20px 40px}}
.loco-hero-kicker{font-size:12px;font-weight:700;letter-spacing:.16em;text-transform:uppercase;color:rgba(255,255,255,.55);margin:0 0 14px}
.loco-hero-title{font-family:'Plus Jakarta Sans',sans-serif;font-weight:800;font-size:clamp(34px,5vw,56px);line-height:1.08;letter-spacing:-0.035em;color:#fff;margin:0 0 16px}
.loco-hero-sub{font-size:16px;line-height:1.65;color:rgba(255,255,255,.72);max-width:460px;margin:0 0 28px}
.loco-hero-actions{display:flex;flex-wrap:wrap;align-items:center;gap:12px;margin-bottom:22px}
.loco-hero-loc{display:inline-flex;align-items:center;gap:8px;padding:10px 14px;border-radius:999px;border:1px solid rgba(255,255,255,.22);background:rgba(255,255,255,.08);color:#fff;font-size:13.5px;font-weight:600}
.loco-hero-loc select{border:none;outline:none;background:transparent;color:#fff;font-size:13.5px;font-weight:600;cursor:pointer;max-width:130px}
.loco-hero-loc select option{color:#0F172A;background:#fff}
.loco-hero-meta{display:flex;flex-wrap:wrap;align-items:center;gap:10px;font-size:13px;color:rgba(255,255,255,.5)}
.loco-hero-meta .dot{width:4px;height:4px;border-radius:50%;background:rgba(255,255,255,.35)}
.loco-hero-stage{position:relative}
.loco-hero-visual{position:relative;border-radius:24px;overflow:hidden;aspect-ratio:4/3;background:#16161D;box-shadow:0 30px 80px rgba(0,0,0,.45)}
.loco-hero-visual img{width:100%;height:100%;object-fit:cover}
.loco-hero-product-tag{position:absolute;left:16px;bottom:16px;right:16px;padding:12px 16px;border-radius:14px;background:rgba(11,11,15,.78);backdrop-filter:blur(12px);color:#fff;display:flex;justify-content:space-between;align-items:center;gap:12px}
.loco-hero-product-tag strong{font-size:14px;font-weight:700;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.loco-hero-product-tag span{font-size:13px;font-weight:600;opacity:.9;flex-shrink:0}
.loco-hero-thumbs{display:flex;gap:10px;margin-top:14px;justify-content:flex-end}
.loco-hero-thumb{width:56px;height:56px;border-radius:12px;overflow:hidden;border:2px solid transparent;padding:0;background:#16161D;cursor:pointer;opacity:.7;transition:all .2s}
.loco-hero-thumb img{width:100%;height:100%;object-fit:cover}
.loco-hero-thumb:hover,.loco-hero-thumb.active{opacity:1;border-color:rgba(255,255,255,.55);transform:translateY(-2px)}

.loco-search-wrap{background:var(--bg);border-bottom:1px solid var(--border);padding:18px 0}
.loco-search{max-width:720px;margin:0 auto;padding:0 20px;display:flex;align-items:center;gap:12px;background:var(--card);border:1px solid var(--border);border-radius:999px;padding:8px 10px 8px 18px;box-shadow:var(--shadow-sm)}
.loco-search input{flex:1;border:none;outline:none;background:transparent;color:var(--text);font-size:15px;padding:8px 0}

.loco-cats{padding:40px 0 28px;background:var(--bg)}
.loco-cats-inner{max-width:1280px;margin:0 auto;padding:0 20px}
.loco-cats-head{text-align:center;margin-bottom:24px}
.loco-cats-head h2{font-family:'Plus Jakarta Sans',sans-serif;font-weight:800;font-size:clamp(22px,2.8vw,28px);letter-spacing:-0.03em;margin:0 0 8px;color:var(--text);line-height:1.15;animation:sb-heading-in .75s var(--ease-out) both}
.loco-cats-head h2 span{color:var(--muted);font-weight:700}
.loco-cats-head p{margin:0;font-size:14px;color:var(--dim);animation:sb-heading-in .7s var(--ease-out) .1s both}
.loco-cats-grid{display:grid;grid-template-columns:repeat(7,1fr);gap:12px 10px;justify-items:center}
@media(max-width:1100px){.loco-cats-grid{grid-template-columns:repeat(5,1fr)}}
@media(max-width:768px){.loco-cats-grid{grid-template-columns:repeat(4,1fr);gap:10px}}
@media(max-width:480px){.loco-cats-grid{grid-template-columns:repeat(3,1fr)}}
.olx-cat{display:flex;flex-direction:column;align-items:center;gap:8px;width:100%;max-width:120px;padding:8px 4px;border:none;background:transparent;cursor:pointer;border-radius:12px;transition:transform .2s var(--ease-out)}
.olx-cat:hover{transform:translateY(-3px)}
.olx-cat-icon{width:72px;height:72px;border-radius:16px;background:var(--bg2);border:1px solid var(--border);display:flex;align-items:center;justify-content:center;box-shadow:var(--shadow-sm);transition:border-color .2s,box-shadow .2s,background .2s}
.olx-cat:hover .olx-cat-icon,.olx-cat.active .olx-cat-icon{border-color:var(--borderH);box-shadow:var(--shadow-lg);background:var(--card)}
.olx-cat-label{font-size:12.5px;font-weight:600;color:var(--text);text-align:center;line-height:1.25;max-width:100px}
.loco-cat-card{display:grid;grid-template-columns:1fr 110px;gap:12px;align-items:center;text-align:left;background:var(--card);border:1px solid var(--border);border-radius:18px;padding:16px 16px 16px 18px;cursor:pointer;transition:transform .25s var(--ease-out),box-shadow .25s,border-color .2s;color:inherit}
.loco-cat-card:hover,.loco-cat-card.active{transform:translateY(-3px);box-shadow:var(--shadow-lg);border-color:var(--borderH)}
.loco-cat-top{display:flex;align-items:center;justify-content:space-between;gap:8px;margin-bottom:4px}
.loco-cat-name{font-weight:700;font-size:15px;color:var(--text)}
.loco-cat-count{font-size:12px;font-weight:700;padding:3px 9px;border-radius:999px;background:var(--tint);color:var(--muted)}
.loco-cat-info p{margin:0;font-size:12.5px;color:var(--dim);line-height:1.4}
.loco-cat-media{height:88px;border-radius:12px;overflow:hidden;background:var(--skel);display:flex;align-items:center;justify-content:center}
.loco-cat-media img{width:100%;height:100%;object-fit:cover}
.loco-cat-icon{opacity:.7}

.loco-editorial{padding:56px 0;background:linear-gradient(180deg,var(--bg2) 0%,var(--bg) 100%);position:relative;overflow:hidden}
.loco-editorial-inner{max-width:1280px;margin:0 auto;padding:0 20px;display:grid;grid-template-columns:1fr 1.15fr;gap:40px;align-items:center;position:relative;z-index:1}
@media(max-width:900px){.loco-editorial-inner{grid-template-columns:1fr;gap:28px}}
.loco-editorial-copy{padding:8px 0}
.loco-editorial-copy .eyebrow{margin-bottom:12px}
.loco-editorial-copy h2{font-family:'Plus Jakarta Sans',sans-serif;font-weight:800;font-size:clamp(28px,3.4vw,40px);letter-spacing:-0.035em;line-height:1.12;margin:0 0 16px;color:var(--text);animation:sb-heading-in .75s var(--ease-out) both}
.loco-editorial-copy p{font-size:15.5px;line-height:1.75;color:var(--muted);margin:0 0 20px;max-width:440px;animation:sb-heading-in .7s var(--ease-out) .08s both}
.loco-editorial-stats{display:flex;flex-wrap:wrap;gap:18px;margin-bottom:22px}
.loco-editorial-stat{display:flex;flex-direction:column;gap:2px}
.loco-editorial-stat strong{font-family:'Plus Jakarta Sans',sans-serif;font-size:20px;font-weight:800;color:var(--text)}
.loco-editorial-stat span{font-size:12px;color:var(--dim);font-weight:600;letter-spacing:.02em}
.loco-editorial-grid{display:grid;grid-template-columns:1.2fr 1fr;grid-template-rows:1fr 1fr;gap:14px;min-height:340px}
.loco-editorial-item{border:none;padding:0;border-radius:18px;overflow:hidden;background:var(--card);cursor:pointer;border:1px solid var(--border);position:relative;box-shadow:var(--shadow-sm);transition:transform .3s var(--ease-out),box-shadow .3s}
.loco-editorial-item:first-child{grid-row:1 / -1}
.loco-editorial-item img{width:100%;height:100%;object-fit:cover;min-height:140px}
.loco-editorial-item:hover{transform:translateY(-5px);box-shadow:var(--shadow-lg)}
.loco-editorial-item .ed-cap{position:absolute;left:0;right:0;bottom:0;padding:14px 16px;background:linear-gradient(transparent,rgba(0,0,0,.72));color:#fff;font-size:13px;font-weight:600}

/* Location select */
.loc-select-wrap{display:inline-flex;align-items:center;gap:6px;padding:6px 10px;border-radius:999px;border:1px solid var(--border);background:var(--card);margin-right:6px}
.loc-select{border:none;outline:none;background:transparent;color:var(--text);font-size:13px;font-weight:600;cursor:pointer;max-width:120px}
.loc-select option{background:#fff;color:#0F172A}

/* Hero glow + image motion */
.loco-hero-glow{position:absolute;inset:0;pointer-events:none;background:radial-gradient(60% 50% at 70% 40%,rgba(255,255,255,.08),transparent 65%),radial-gradient(40% 35% at 20% 80%,rgba(129,140,248,.12),transparent 70%);animation:sb-glow-pulse 6s ease-in-out infinite}
.loco-hero-img{width:100%;height:100%;object-fit:cover;transform:scale(1.04);transition:transform 1.1s var(--ease-out),opacity .45s ease;animation:sb-kenburns 14s ease-in-out infinite alternate}
.loco-hero-visual:hover .loco-hero-img{transform:scale(1.08)}
.loco-hero-visual{animation:sb-hero-enter .75s var(--ease-out) both,sb-float-soft 7s ease-in-out .75s infinite}
.loco-hero-product-tag{animation:sb-fade-slide .55s var(--ease-out) .2s both}
@keyframes sb-kenburns{0%{transform:scale(1.02) translate(0,0)}100%{transform:scale(1.1) translate(-1.5%,-1%)}}
@keyframes sb-float-soft{0%,100%{transform:translateY(0)}50%{transform:translateY(-10px)}}
@keyframes sb-glow-pulse{0%,100%{opacity:.55}50%{opacity:1}}
@keyframes sb-hero-enter{0%{opacity:0;transform:translateY(20px) scale(.95);filter:blur(8px)}100%{opacity:1;transform:none;filter:none}}

/* 3D-ish card highlight + lift */
.pcard-in{transition:transform .28s var(--ease-out),box-shadow .35s ease,border-color .25s}
.pcard:hover .pcard-in{transform:translateY(-6px) scale(1.01);box-shadow:0 20px 48px rgba(0,0,0,.45)}
.selbuy-root[data-theme="light"] .pcard:hover .pcard-in{box-shadow:0 18px 40px rgba(15,23,42,.14)}
.pcard-media img.pimg{transition:transform .7s var(--ease-out)}
.pcard:hover .pimg{transform:scale(1.08)}

/* Section reveal polish */
.reveal{opacity:0;transform:translateY(18px) scale(.985);filter:blur(2px);transition:opacity .55s var(--ease-out),transform .55s var(--ease-out),filter .55s ease}
.reveal.in{opacity:1;transform:none;filter:none}

/* Category card motion */
.loco-cat-card{transition:transform .3s var(--ease-out),box-shadow .3s,border-color .2s}
.loco-cat-card:hover{transform:translateY(-5px) scale(1.01)}
.loco-cat-media img{transition:transform .6s var(--ease-out)}
.loco-cat-card:hover .loco-cat-media img{transform:scale(1.07)}

/* Editorial items */
.loco-editorial-item{transition:transform .35s var(--ease-out),box-shadow .35s}
.loco-editorial-item:hover{transform:translateY(-6px) scale(1.02)}
.loco-editorial-item img{transition:transform .7s var(--ease-out)}
.loco-editorial-item:hover img{transform:scale(1.06)}

/* Sell / promo banner (OLX-style) */
.sell-promo{padding:28px 20px 8px;background:var(--bg)}
.sell-promo-inner{max-width:1280px;margin:0 auto;border-radius:20px;overflow:hidden;display:grid;grid-template-columns:1.1fr 1fr;background:linear-gradient(120deg,#312E81 0%,#4F46E5 45%,#7C3AED 100%);box-shadow:var(--shadow-lg);min-height:200px}
@media(max-width:800px){.sell-promo-inner{grid-template-columns:1fr}}
.sell-promo-copy{padding:36px 40px;color:#fff;display:flex;flex-direction:column;justify-content:center;gap:10px}
.sell-promo-copy .kicker{font-size:12px;font-weight:700;letter-spacing:.12em;text-transform:uppercase;opacity:.85}
.sell-promo-copy h3{margin:0;font-family:'Plus Jakarta Sans',sans-serif;font-size:clamp(24px,3vw,32px);font-weight:800;letter-spacing:-0.03em;line-height:1.15}
.sell-promo-copy p{margin:0;font-size:14.5px;line-height:1.6;opacity:.9;max-width:380px}
.sell-promo-actions{display:flex;flex-wrap:wrap;gap:10px;margin-top:8px}
.sell-promo-visual{position:relative;min-height:180px;background:rgba(0,0,0,.15);display:flex;align-items:center;justify-content:center;padding:20px}
.sell-promo-visual img{max-width:100%;max-height:200px;object-fit:contain;border-radius:12px;box-shadow:0 16px 40px rgba(0,0,0,.35)}
.sell-promo .btn-white{background:#fff;color:#312E81;border:none;border-radius:999px;padding:12px 22px;font-weight:700;font-size:14px;cursor:pointer}
.sell-promo .btn-outline-white{background:transparent;color:#fff;border:1.5px solid rgba(255,255,255,.45);border-radius:999px;padding:11px 20px;font-weight:600;font-size:14px;cursor:pointer}

/* Location picker panel */
.loc-panel{position:absolute;top:calc(100% + 8px);left:0;z-index:50;width:280px;background:var(--card);border:1px solid var(--border);border-radius:14px;box-shadow:var(--shadow-lg);padding:12px;display:none}
.loc-panel.open{display:block}
.loc-panel-title{font-size:12px;font-weight:700;color:var(--dim);letter-spacing:.06em;text-transform:uppercase;margin-bottom:8px}
.loc-panel button{display:flex;align-items:center;gap:8px;width:100%;padding:9px 10px;border:none;background:transparent;border-radius:10px;font-size:13.5px;color:var(--text);cursor:pointer;text-align:left}
.loc-panel button:hover{background:var(--tint)}
.loc-panel .loc-map-btn{margin-top:6px;border:1px dashed var(--border);justify-content:center;font-weight:600;color:var(--accent)}

/* Reduced motion safety */
@media (prefers-reduced-motion: reduce){
  .loco-hero-glow,.loco-hero-visual,.loco-hero-img,.loco-hero-product-tag,.anim-float{animation:none!important}
  .reveal,.section-head-eyebrow,.section-head-title,.section-head-right{opacity:1;transform:none;filter:none;transition:none;animation:none!important}
  .flash-deals-grid .reveal.in .pcard{animation:none!important}
  .pcard:hover .pcard-in,.loco-cat-card:hover,.loco-editorial-item:hover{transform:none}
}

`;

export default function SelbuyMarketplace() {
  useFonts();
  const reduced = useReducedMotion();
  const { theme, settings: siteSettings, toggleTheme: toggleSiteTheme } = useTheme();

  const [theming, setTheming] = useState(false);
  const toggleTheme = () => {
    setTheming(true);
    toggleSiteTheme();
    window.setTimeout(() => setTheming(false), 480);
  };

  const [scrolled, setScrolled] = useState(false);
  const [mobile, setMobile] = useState(false);
  const [sessionUser] = useState<SessionUser | null>(() => getSessionUser());
  const [accountOpen, setAccountOpen] = useState(false);
  const accountLinks = sessionUser ? ACCOUNT_LINKS[sessionUser.role] || ACCOUNT_LINKS.buyer : [];

  useEffect(() => {
    if (!accountOpen) return;
    const close = () => setAccountOpen(false);
    const t = setTimeout(() => document.addEventListener("click", close), 0);
    return () => {
      clearTimeout(t);
      document.removeEventListener("click", close);
    };
  }, [accountOpen]);
  const [query, setQuery] = useState(() => {
    if (typeof window === "undefined") return "";
    return new URLSearchParams(window.location.search).get("q") || "";
  });
  // What is typed in the box. The product list only reloads when a search is submitted.
  const [searchText, setSearchText] = useState(query);
  // Typo correction from the server ("ipone" -> "iphone"); exactSearch = "search instead for" the typed words
  const [searchCorrection, setSearchCorrection] = useState<{ original: string; corrected: string } | null>(null);
  const [exactSearch, setExactSearch] = useState(false);
  const [location, setLocation] = useState("All");
  const [selectedCategory, setSelectedCategory] = useState<string | null>(null);
  const [selectedSub, setSelectedSub] = useState<string | null>(null);
  const [catMenuOpen, setCatMenuOpen] = useState(false);
  const [hoverCat, setHoverCat] = useState<string | null>(null);
  const [visibleCount, setVisibleCount] = useState(12);
  const [detailProduct, setDetailProduct] = useState<ApiProduct | null>(null);
  const [detailRect, setDetailRect] = useState<DOMRect | null>(null);
  const [heroSlide, setHeroSlide] = useState(0);

  const [products, setProducts] = useState<ApiProduct[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [recommended, setRecommended] = useState<ApiProduct[]>([]);
  const [recLoading, setRecLoading] = useState(true);
  const [recSource, setRecSource] = useState<string>("");
  const [recError, setRecError] = useState("");

  const [cart, setCart] = useState<CartItem[]>([]);
  const [cartOpen, setCartOpen] = useState(false);
  const [cartBump, setCartBump] = useState(0);
  const [cartSyncing, setCartSyncing] = useState(false);
  const [cartError, setCartError] = useState("");
  const cartBtnRef = useRef<HTMLButtonElement>(null);
  const cartCount = cart.reduce((s, i) => s + i.qty, 0);

  /* ===================================================
     1. INITIAL SESSION — ensure guest cookie + load cart
     =================================================== */
  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        await ensureGuestSession();
        if (cancelled) return;
        const items = await apiFetchGuestCart();
        if (!cancelled) setCart(items);
      } catch (e) {
        console.error("Guest cart load failed:", e);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  /* ---------- Cart actions ---------- */
  const addToCart = async (product: ApiProduct) => {
    if (!product?.id) return;
    setCartSyncing(true);
    setCartError("");
    try {
      await apiGuestCartAdd(String(product.id), 1);
      const items = await apiFetchGuestCart();
      setCart(items);
      setCartBump((b) => b + 1);
      void trackRecommendationSignal("add_to_cart", String(product.id));
    } catch (addError) {
      const message = addError instanceof Error ? addError.message : "Unable to add to cart";
      setCartError(message);
      console.error("Welcome cart add failed:", message);
    } finally {
      setCartSyncing(false);
    }
  };

  const changeQty = async (id: string, d: number) => {
    const item = cart.find((c) => c.id === id);
    if (!item) return;
    const next = Math.max(1, item.qty + d);
    setCartSyncing(true);
    setCartError("");
    try {
      await apiGuestCartUpdate(id, next);
      const items = await apiFetchGuestCart();
      setCart(items);
    } catch (qtyError) {
      const message = qtyError instanceof Error ? qtyError.message : "Unable to update cart";
      setCartError(message);
      console.error("Welcome cart qty failed:", message);
    } finally {
      setCartSyncing(false);
    }
  };

  const removeItem = async (id: string) => {
    // Take the item off the screen at once; the server call runs behind it.
    setCart((current) => current.filter((c) => c.id !== id));
    setCartError("");
    try {
      await apiGuestCartRemove(id);
      void trackRecommendationSignal("remove_from_cart", String(id));
    } catch (removeError) {
      const message = removeError instanceof Error ? removeError.message : "Unable to remove cart item";
      setCartError(message);
      console.error("Welcome cart removal failed:", message);
      // The removal failed: reload the cart so the item comes back.
      try {
        setCart(await apiFetchGuestCart());
      } catch {
        /* the error above is already shown */
      }
    }
  };

  /* ---------- Auth redirect (keeps guest data for merge) ---------- */
  const requireAuth = useCallback(
    (action?: string, mode: "signin" | "signup" = "signin", productId?: string) => {
      if (productId) {
        localStorage.setItem("pendingProductId", productId);
        localStorage.setItem("pendingAction", action || "buy_now");
      }
      appNavigate(mode === "signup" ? "/signup" : "/signin");
    },
    []
  );

  const buyNow = useCallback(async (product?: ApiProduct | null) => {
    if (!product?.id) return;
    if (!isLoggedIn()) {
      requireAuth("buy_now", "signin", product.id);
      return;
    }
    appNavigate(`/checkout?mode=buy-now&productId=${encodeURIComponent(product.id)}`);
  }, [requireAuth]);

  const openBidding = useCallback((product?: ApiProduct | null) => {
    if (!product?.id) return;
    if (!isLoggedIn()) {
      requireAuth("bid", "signin", product.id);
      return;
    }
    appNavigate(`/product/${product.id}`);
  }, [requireAuth]);

  // ---- Listing filters (left sidebar on search results / when "Filters" is opened) ----
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [fCondition, setFCondition] = useState<"" | "new" | "used">("");
  const [fSeller, setFSeller] = useState<"" | "business" | "individual">("");
  const [fMinDraft, setFMinDraft] = useState("");
  const [fMaxDraft, setFMaxDraft] = useState("");
  const [fPrice, setFPrice] = useState<{ min: number | null; max: number | null }>({ min: null, max: null });
  const [fOnSale, setFOnSale] = useState(false);
  const [fAuctions, setFAuctions] = useState(false);
  const [fBuyNow, setFBuyNow] = useState(false);
  const [sortBy, setSortBy] = useState<"newest" | "price_asc" | "price_desc" | "popular">("newest");
  const [listView, setListView] = useState<"grid" | "list">("grid");

  const clearListingFilters = () => {
    setFCondition(""); setFSeller(""); setFMinDraft(""); setFMaxDraft("");
    setFPrice({ min: null, max: null }); setFOnSale(false); setFAuctions(false); setFBuyNow(false);
    setSortBy("newest");
  };
  const applyPrice = () => {
    const min = fMinDraft.trim() === "" ? null : Math.max(0, Number(fMinDraft));
    const max = fMaxDraft.trim() === "" ? null : Math.max(0, Number(fMaxDraft));
    setFPrice({ min: Number.isFinite(min as number) ? min : null, max: Number.isFinite(max as number) ? max : null });
    setVisibleCount(12);
  };

  const listedProducts = useMemo(() => {
    const isUsed = isUsedCondition;
    const out = products.filter((p) => {
      if (fCondition === "used" && !isUsed(p.condition)) return false;
      if (fCondition === "new" && isUsed(p.condition)) return false;
      if (fSeller && String(p.seller?.seller_type || "").toLowerCase() !== fSeller) return false;
      const price = Number(p.is_auction ? p.current_bid || p.price : p.price) || 0;
      if (fPrice.min !== null && price < fPrice.min) return false;
      if (fPrice.max !== null && price > fPrice.max) return false;
      if (fOnSale && !(p.old_price && p.old_price > p.price)) return false;
      if (fAuctions !== fBuyNow) {
        if (fAuctions && !p.is_auction) return false;
        if (fBuyNow && p.is_auction) return false;
      }
      return true;
    });
    const priceOf = (p: ApiProduct) => Number(p.is_auction ? p.current_bid || p.price : p.price) || 0;
    if (sortBy === "price_asc") out.sort((a, b) => priceOf(a) - priceOf(b));
    else if (sortBy === "price_desc") out.sort((a, b) => priceOf(b) - priceOf(a));
    else if (sortBy === "popular") out.sort((a, b) => (b.views || 0) - (a.views || 0));
    else out.sort((a, b) => new Date(b.created_at || 0).getTime() - new Date(a.created_at || 0).getTime());
    return out;
  }, [products, fCondition, fSeller, fPrice, fOnSale, fAuctions, fBuyNow, sortBy]);

  const filtersActive = Boolean(fCondition || fSeller || fPrice.min !== null || fPrice.max !== null || fOnSale || fAuctions || fBuyNow);

  // ---- Product count per category (shown in the categories menu) ----
  const [categoryCounts, setCategoryCounts] = useState<Record<string, number>>({});
  const loadCategoryCounts = useCallback(async () => {
    try {
      const res = await fetch(`${API_BASE}/products/categories`);
      const json = await res.json();
      if (!json?.success || !Array.isArray(json.data)) return;
      const next: Record<string, number> = {};
      for (const row of json.data) next[String(row.name).trim().toLowerCase()] = Number(row.count) || 0;
      setCategoryCounts(next);
    } catch {
      /* counts are optional */
    }
  }, []);
  useEffect(() => {
    void loadCategoryCounts();
  }, [loadCategoryCounts]);
  const countFor = (name: string) => categoryCounts[name.trim().toLowerCase()] ?? 0;

  // ---- Wishlist ("Save") ----
  const [savedIds, setSavedIds] = useState<Set<string>>(() => new Set());
  const [wishNotice, setWishNotice] = useState<{ text: string; link?: boolean } | null>(null);
  const noticeTimer = useRef<number | undefined>(undefined);

  const showWishNotice = useCallback((text: string, link = false) => {
    setWishNotice({ text, link });
    if (noticeTimer.current) window.clearTimeout(noticeTimer.current);
    noticeTimer.current = window.setTimeout(() => setWishNotice(null), 2600);
  }, []);

  const wishlistHeaders = useCallback(async (json = false) => {
    const headers: Record<string, string> = { ...getRecommendationHeaders() };
    if (json) headers["Content-Type"] = "application/json";
    if (!headers.Authorization) headers["x-guest-id"] = await ensureGuestSession();
    return headers;
  }, []);

  // Load what is already saved so hearts show filled
  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const response = await fetch(`${API_BASE}/wishlist`, { credentials: "include", headers: await wishlistHeaders() });
        const result = await response.json().catch(() => ({}));
        const rows = Array.isArray(result.items) ? result.items : Array.isArray(result.data) ? result.data : [];
        if (active && response.ok) setSavedIds(new Set(rows.map((r: any) => String(r.product_id || r.id))));
      } catch {
        /* wishlist state is optional */
      }
    })();
    return () => { active = false; };
  }, [wishlistHeaders]);

  const sessionExpired = useCallback(() => {
    // Token is no longer valid on the server: clear it so the user can sign in again cleanly.
    try {
      localStorage.removeItem("token");
      localStorage.removeItem("user");
    } catch {
      /* ignore */
    }
    window.alert("Your session has expired. Please sign in again.");
    appNavigate("/signin?next=%2Fwelcome");
  }, []);

  const saveToWishlist = useCallback(
    async (productId: string) => {
      const wasSaved = savedIds.has(productId);
      // optimistic UI
      setSavedIds((prev) => {
        const next = new Set(prev);
        if (wasSaved) next.delete(productId);
        else next.add(productId);
        return next;
      });
      try {
        const response = wasSaved
          ? await fetch(`${API_BASE}/wishlist/${encodeURIComponent(productId)}`, {
              method: "DELETE",
              credentials: "include",
              headers: await wishlistHeaders(),
            })
          : await fetch(`${API_BASE}/wishlist`, {
              method: "POST",
              credentials: "include",
              headers: await wishlistHeaders(true),
              body: JSON.stringify({ productId }),
            });
        const result = await response.json().catch(() => ({}));
        if (response.status === 401 && isLoggedIn()) return sessionExpired();
        if (!response.ok || !result.success) throw new Error(result.message || "Unable to update your wishlist");
        if (wasSaved) {
          showWishNotice("Removed from wishlist");
        } else {
          void trackRecommendationSignal("wishlist", productId);
          showWishNotice(
            isLoggedIn() ? "Saved to your wishlist" : "Saved — sign in to keep it on your account",
            isLoggedIn(),
          );
        }
      } catch (error) {
        console.error("Wishlist update failed:", error);
        setSavedIds((prev) => {
          const next = new Set(prev);
          if (wasSaved) next.add(productId);
          else next.delete(productId);
          return next;
        });
        showWishNotice(error instanceof Error ? error.message : "Unable to update your wishlist");
      }
    },
    [savedIds, wishlistHeaders, sessionExpired, showWishNotice]
  );

  /* ---------- Recommendations ---------- */
  // Several refreshes can be in flight (focus, view signal, search). Only the newest one may
  // update the shelf, otherwise an older response (from before the click) overwrites the
  // related products that the newer request returned.
  const recRequestSeq = useRef(0);
  const fetchRecommendations = useCallback(
    async (silent = false) => {
      const requestId = ++recRequestSeq.current;
      // Background refreshes keep the current shelf visible (no skeleton -> no layout jump)
      if (!silent) setRecLoading(true);
      try {
        const guestId = await ensureGuestSession();
        const controller = new AbortController();
        const timeout = setTimeout(() => controller.abort(), 8000);

        const res = await fetch(
          `${API_BASE}/recommendations?n=12&location=${encodeURIComponent(location)}`,
          {
            signal: controller.signal,
            credentials: "include",
            headers: {
              ...getRecommendationHeaders(),
              "x-anonymous-id": guestId,
            },
          }
        );
        clearTimeout(timeout);

        if (!res.ok) throw new Error(`Recommendations API ${res.status}`);
        const json = await res.json();
        if (!json.success || !Array.isArray(json.data)) {
          throw new Error(json.message || "Recommendations could not be loaded");
        }
        if (requestId !== recRequestSeq.current) return;
        setRecommended(json.data);
        setRecSource(json.source || "");
        setRecError("");
      } catch (err) {
        console.error("Fetch recommendations failed:", err);
        if (!silent && requestId === recRequestSeq.current) {
          setRecSource("error");
          setRecError("We couldn't load recommendations right now.");
        }
      } finally {
        if (!silent) setRecLoading(false);
      }
    },
    [location]
  );

  /* ---------- Products ---------- */
  const fetchProducts = useCallback(async (silent = false) => {
    // silent = background refresh (realtime / poll / focus): keep the page as it is and only
    // swap the data, otherwise every section unmounts and the scroll position jumps.
    if (!silent) {
      setLoading(true);
      setError(null);
    }
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 20000);
    try {
      const params = new URLSearchParams();
      params.set("limit", "200");
      params.set("page", "1");
      if (selectedCategory) params.set("category", selectedCategory);
      if (location && location !== "All") params.set("location", location);
      if (query.trim()) params.set("search", query.trim());
      if (query.trim() && exactSearch) params.set("exact", "1");

      const fetchPage = async (page: number) => {
        const pageParams = new URLSearchParams(params);
        pageParams.set("page", String(page));
        const response = await fetch(`${API_BASE}/products?${pageParams.toString()}`, {
          signal: controller.signal,
          headers: { Accept: "application/json" },
        });
        if (!response.ok) throw new Error(`API ${response.status}`);
        const result = await response.json();
        if (!result.success || !Array.isArray(result.data)) {
          throw new Error(result.message || "Products could not be loaded");
        }
        return result as {
          success: true;
          data: ApiProduct[];
          total?: number;
          count?: number;
          searchCorrection?: { original: string; corrected: string };
        };
      };

      const firstPage = await fetchPage(1);
      setSearchCorrection(firstPage.searchCorrection || null);
      const total = Number(firstPage.total ?? firstPage.count ?? firstPage.data.length);
      const pageCount = Math.ceil(total / 200);
      const pages: ApiProduct[][] = [firstPage.data];

      for (let firstPageNumber = 2; firstPageNumber <= pageCount; firstPageNumber += 4) {
        const batch = Array.from(
          { length: Math.min(4, pageCount - firstPageNumber + 1) },
          (_, index) => firstPageNumber + index,
        );
        const batchResults = await Promise.all(batch.map(fetchPage));
        pages.push(...batchResults.map((result) => result.data));
      }

      const allProducts = pages.flat();
      setProducts(diversifyProductsBySeller(allProducts));
    } catch (err: any) {
      console.error("Fetch products failed:", err);
      const msg =
        err?.name === "AbortError"
          ? "Server response timed out. Is the backend running?"
          : "Products could not be loaded. Please check the backend (localhost:5000) or API URL.";
      if (!silent) {
        setError(msg);
        setProducts([]);
      }
    } finally {
      clearTimeout(timeout);
      if (!silent) setLoading(false);
    }
  }, [selectedCategory, location, query, exactSearch]);

  useEffect(() => {
    fetchProducts();
  }, [fetchProducts]);

  useEffect(() => {
    let refreshTimer: number | undefined;
    const refresh = () => {
      if (refreshTimer) window.clearTimeout(refreshTimer);
      // product views also fire realtime "products" updates, so batch them
      refreshTimer = window.setTimeout(() => {
        void fetchProducts(true);
        void loadCategoryCounts();
      }, 2000);
    };
    const disconnect = connectRealtime((event) => {
      if (event.type === "products") refresh();
    });
    const poll = window.setInterval(() => {
      if (document.visibilityState === "visible") void fetchProducts(true);
    }, 60_000);
    window.addEventListener("focus", refresh);
    return () => {
      disconnect();
      window.clearInterval(poll);
      window.removeEventListener("focus", refresh);
      if (refreshTimer) window.clearTimeout(refreshTimer);
    };
  }, [fetchProducts]);

  useEffect(() => {
    const searchTerm = query.trim();
    if (searchTerm.length < 2) return;
    const timer = window.setTimeout(() => {
      void trackRecommendationSignal("search", undefined, searchTerm);
    }, 600);
    return () => window.clearTimeout(timer);
  }, [query]);

  useEffect(() => {
    if (!loading) {
      void fetchRecommendations();
    }
  }, [loading, fetchRecommendations]);

  useEffect(() => {
    let timer: number | undefined;
    const refresh = () => {
      if (timer) window.clearTimeout(timer);
      timer = window.setTimeout(() => void fetchRecommendations(true), 350);
    };
    window.addEventListener("selbuy:recommendation-signal", refresh);
    return () => {
      if (timer) window.clearTimeout(timer);
      window.removeEventListener("selbuy:recommendation-signal", refresh);
    };
  }, [fetchRecommendations]);

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 40);
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  useEffect(() => {
    if (!catMenuOpen) return;
    const handler = () => setCatMenuOpen(false);
    const t = setTimeout(() => document.addEventListener("click", handler), 0);
    return () => {
      clearTimeout(t);
      document.removeEventListener("click", handler);
    };
  }, [catMenuOpen]);

  const fixedProducts = useMemo(
    () => products.filter((p) => !p.is_auction),
    [products]
  );
  const auctionProducts = useMemo(
    () => products.filter((p) => p.is_auction),
    [products]
  );
  const featured = useMemo(() => fixedProducts.slice(0, 12), [fixedProducts]);
  const newest = useMemo(
    () =>
      [...fixedProducts]
        .sort(
          (a, b) =>
            new Date(b.created_at || 0).getTime() - new Date(a.created_at || 0).getTime()
        )
        .slice(0, 8),
    [fixedProducts]
  );
  const trending = useMemo(
    () =>
      [...fixedProducts]
        .sort((a, b) => (b.views || 0) - (a.views || 0))
        .slice(0, 12),
    [fixedProducts]
  );
  const flashDeals = useMemo(
    () =>
      fixedProducts
        .filter((p) => p.old_price && p.old_price > p.price)
        .slice(0, 10),
    [fixedProducts]
  );

  /* Hero stage product timeline (auto-rotate with dissolve) */
  const heroProducts = useMemo(() => {
    const pool = [
      ...featured.slice(0, 6),
      ...newest.slice(0, 4),
      ...trending.slice(0, 4),
      ...flashDeals.slice(0, 4),
    ];
    const seen = new Set<string>();
    const unique: ApiProduct[] = [];
    for (const p of pool) {
      if (!p?.id || seen.has(p.id)) continue;
      seen.add(p.id);
      unique.push(p);
      if (unique.length >= 8) break;
    }
    return unique;
  }, [featured, newest, trending, flashDeals]);

  useEffect(() => {
    if (heroProducts.length < 2 || reduced) return;
    const id = window.setInterval(() => {
      setHeroSlide((s) => (s + 1) % heroProducts.length);
    }, 4000);
    return () => window.clearInterval(id);
  }, [heroProducts.length, reduced]);

  const handleCategoryClick = (name: string) => {
    setSelectedCategory(name);
    setSelectedSub(null);
    setCatMenuOpen(false);
    setVisibleCount(12);
    document
      .getElementById("all-products")
      ?.scrollIntoView({ behavior: reduced ? "auto" : "smooth" });
  };

  const handleSubClick = (main: string, sub: string) => {
    setSelectedCategory(main);
    setSelectedSub(sub);
    setCatMenuOpen(false);
    setVisibleCount(12);
    document
      .getElementById("all-products")
      ?.scrollIntoView({ behavior: reduced ? "auto" : "smooth" });
  };

  const submitSearch = (text: string) => {
    const term = text.trim();
    saveRecentSearch(term);
    setExactSearch(false);
    if (term === query) void fetchProducts();
    else setQuery(term);
    setVisibleCount(12);
    document
      .getElementById("all-products")
      ?.scrollIntoView({ behavior: reduced ? "auto" : "smooth" });
  };

  const clearCategory = () => {
    setSelectedCategory(null);
    setSelectedSub(null);
  };

  const openDetail = (p: ApiProduct, rect: DOMRect | null) => {
    setDetailRect(rect);
    setDetailProduct(p);
  };

  const renderCard = (p: ApiProduct, recommendationReason?: string) => (
    <ProductCard
      product={p}
      recommendationReason={recommendationReason}
      onOpen={(rect) => {
        void trackRecommendationSignal("click", String(p.id));
        openDetail(p, rect);
      }}
      saved={savedIds.has(String(p.id))}
      onSave={() =>
        void saveToWishlist(String(p.id))
      }
      onBuy={() => void buyNow(p)}
      onBid={() => openBidding(p)}
      onAddToCart={() => addToCart(p)}
    />
  );

  const recommendationReasonLabel = ["trained_model", "hybrid", "als", "content", "selbuy_live_content"].includes(recSource)
    ? "Matched to your shopping taste"
    : recSource === "related" || recSource === "supabase_personalized"
      ? "Similar to your recent activity"
      : recSource === "popular" || recSource === "popular_fallback"
        ? "Popular near you"
        : "Recommended for you";

  return (
    <div
      className={`selbuy-root${theming ? " theming" : ""}`}
      data-theme={theme}
      style={{
        background: C.bg,
        color: C.text,
        minHeight: "100vh",
        // "clip" (not "hidden"): hidden turns this div into a scroll box, which stops the
        // sticky header from sticking to the window when the page scrolls.
        overflowX: "clip",
      }}
    >
      <style>{GLOBAL_CSS}</style>

      <ProductDetail
        product={detailProduct}
        originRect={detailRect}
        reduced={reduced}
        onClose={() => setDetailProduct(null)}
        onBuy={() => void buyNow(detailProduct)}
        onAddToCart={() =>
          detailProduct && addToCart(detailProduct)
        }
        onBid={() => openBidding(detailProduct)}
      />

      {wishNotice && (
        <div className="wish-toast" role="status">
          <Heart size={15} fill="#EF4444" color="#EF4444" />
          {wishNotice.text}
          {wishNotice.link && <a href="/buyer/wishlist" onClick={(e) => { e.preventDefault(); appNavigate("/buyer/wishlist"); }}>View</a>}
        </div>
      )}

      <CartDrawer
        open={cartOpen}
        items={cart}
        onClose={() => setCartOpen(false)}
        onQty={changeQty}
        onRemove={removeItem}
        onCheckout={() => {
          if (isLoggedIn()) appNavigate("/checkout");
          else requireAuth("checkout");
        }}
        error={cartError}
        syncing={cartSyncing}
        loggedIn={Boolean(sessionUser)}
      />

      {/* ========== NAVBAR ========== */}
      <header className={`hdr${scrolled ? " scrolled" : ""}`}>
        <div className="hdr-bg" />
        <nav className="hdr-nav">
          <a
            href="/"
            style={{
              display: "flex",
              alignItems: "center",
              gap: 10,
              flexShrink: 0,
            }}
          >
            <img
              src={siteSettings.logoUrl || (scrolled && theme === "light" ? "/images/logo/L2.png" : "/images/logo/bv1.png")}
              alt={siteSettings.systemName || "Selbuy"}
              style={{ display: "block", width: 118, height: 38, objectFit: "contain" }}
            />
          </a>

          <div
            style={{ position: "relative", display: siteSettings.navbar?.showCategories === false ? "none" : undefined }}
            className="nav-cats"
            onClick={(e) => e.stopPropagation()}
          >
            <button
              onClick={() => setCatMenuOpen(!catMenuOpen)}
              className="nav-ico"
              style={{
                gap: 6,
                color: "var(--nfg)",
                fontSize: 13.5,
                fontWeight: 600,
                padding: "8px 12px",
                width: "auto",
                border: `1px solid ${catMenuOpen ? "var(--borderH)" : "transparent"}`,
              }}
            >
              Categories{" "}
              <ChevronDown
                size={14}
                style={{
                  transition: "transform .3s var(--ease-pop)",
                  transform: catMenuOpen ? "rotate(180deg)" : "none",
                }}
              />
            </button>

            {catMenuOpen && (
              <div className="cat-menu" onMouseLeave={() => setHoverCat(null)}>
                <div
                  style={{
                    width: 220,
                    borderRight: `1px solid ${C.border}`,
                    padding: "6px 0",
                  }}
                >
                  {CATEGORY_TREE.map((c) => (
                    <div
                      key={c.name}
                      onMouseEnter={() => setHoverCat(c.name)}
                      onClick={() => handleCategoryClick(c.name)}
                      style={{
                        padding: "8px 16px",
                        fontSize: 13.5,
                        color:
                          hoverCat === c.name || selectedCategory === c.name
                            ? C.blue
                            : C.muted,
                        background:
                          hoverCat === c.name ? "var(--tint)" : "transparent",
                        cursor: "pointer",
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "space-between",
                        fontWeight: hoverCat === c.name ? 600 : 500,
                        transition: "color .15s, background-color .15s",
                      }}
                    >
                      <span style={{ display: "flex", alignItems: "center", gap: 9, minWidth: 0 }}>
                        <CatIcon name={c.icon} size={16} /> {c.name}
                      </span>
                      <span style={{ display: "flex", alignItems: "center", gap: 6, flexShrink: 0 }}>
                        <span
                          title={`${countFor(c.name)} products`}
                          style={{
                            minWidth: 24,
                            padding: "1px 7px",
                            borderRadius: 999,
                            fontSize: 11.5,
                            fontWeight: 600,
                            textAlign: "center",
                            background: countFor(c.name) ? "var(--tint)" : "transparent",
                            color: countFor(c.name) ? C.blue : C.dim,
                          }}
                        >
                          {countFor(c.name)}
                        </span>
                        <ChevronRight size={14} />
                      </span>
                    </div>
                  ))}
                </div>
                <div style={{ flex: 1, padding: "12px 16px", minHeight: 280 }}>
                  {(hoverCat
                    ? CATEGORY_TREE.find((c) => c.name === hoverCat)
                    : CATEGORY_TREE[0]
                  )?.subs.map((sub) => (
                    <div
                      key={sub}
                      onClick={() =>
                        handleSubClick(hoverCat || CATEGORY_TREE[0].name, sub)
                      }
                      style={{
                        padding: "9px 12px",
                        fontSize: 13.5,
                        color: C.muted,
                        cursor: "pointer",
                        borderRadius: 10,
                        transition: "background-color .15s",
                      }}
                      onMouseEnter={(e) =>
                        (e.currentTarget.style.background = "var(--tint)")
                      }
                      onMouseLeave={(e) =>
                        (e.currentTarget.style.background = "transparent")
                      }
                    >
                      {sub}
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>

          <div
            className="nav-links"
            style={{ display: "flex", gap: 20, alignItems: "center", marginLeft: 8 }}
          >
            {[
              { label: "Recommended", href: "#recommended" },
              ...(BIDDING_ENABLED ? [{ label: "Live Auctions", href: "#liveauctions" }] : []),
              { label: "All Products", href: "#all-products" },
            ].map((l) => (
              <a key={l.label} href={l.href} className="nav-link">
                {l.label}
              </a>
            ))}
          </div>

          {/* Search (type-ahead suggestions) */}
          <div className="nav-search" role="search">
            <Search size={16} style={{ color: "var(--dim)", flexShrink: 0 }} />
            <SearchSuggest
              value={searchText}
              onChange={setSearchText}
              onSubmit={submitSearch}
              onPickCategory={(main, sub) => (sub ? handleSubClick(main, sub) : handleCategoryClick(main))}
              categoryTree={CATEGORY_TREE}
              placeholder="Search products, brands..."
              panelStyle={{ top: "calc(100% + 10px)", left: -38, right: -44 }}
            />
            <button type="button" className="nav-search-btn btn-grad" aria-label="Search" onClick={() => submitSearch(searchText)}>
              <Search size={15} />
            </button>
          </div>

          <div style={{ marginLeft: "auto", display: "flex", alignItems: "center", gap: 2 }}>
            <button
              className="nav-ico"
              onClick={toggleTheme}
              aria-label={theme === "light" ? "Switch to dark mode" : "Switch to light mode"}
            >
              {theme === "light" ? <Moon size={18} /> : <Sun size={18} />}
            </button>
            <button
              className="nav-ico hide-sm"
              onClick={() => {
                if (isLoggedIn()) appNavigate("/buyer/wishlist");
                else requireAuth("Wishlist / Save products");
              }}
              aria-label="Wishlist"
              title={savedIds.size ? `${savedIds.size} saved` : "Wishlist"}
            >
              <Heart size={18} />
            </button>
            <button
              className="nav-ico hide-sm"
              onClick={() => requireAuth("Notifications")}
              aria-label="Notifications"
            >
              <Bell size={18} />
            </button>
            <button
              ref={cartBtnRef}
              className="nav-ico"
              onClick={() => setCartOpen(true)}
              aria-label="Open cart"
              style={{ position: "relative" }}
            >
              <span
                key={"c" + cartBump}
                className={cartBump > 0 ? "cart-shake" : ""}
                style={{ display: "inline-flex" }}
              >
                {cartSyncing ? (
                  <Loader2 size={18} className="animate-spin" />
                ) : (
                  <ShoppingCart size={18} />
                )}
              </span>
              {cartCount > 0 && (
                <span key={"b" + cartBump} className="cart-badge">
                  {cartCount}
                </span>
              )}
            </button>
            {sessionUser ? (
              <div style={{ position: "relative" }}>
                <button
                  className="nav-ico"
                  onClick={(e) => { e.stopPropagation(); setAccountOpen((o) => !o); }}
                  aria-label="Account menu"
                  aria-expanded={accountOpen}
                  style={{ gap: 6, fontSize: 13.5, fontWeight: 500, padding: "8px 10px", width: "auto" }}
                >
                  <User size={16} />
                  <span className="hide-sm" style={{ maxWidth: 110, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                    {sessionUser.name.split(" ")[0]}
                  </span>
                  <ChevronDown size={14} style={{ transition: "transform .2s ease", transform: accountOpen ? "rotate(180deg)" : "none" }} />
                </button>
                {accountOpen && (
                  <div
                    role="menu"
                    onClick={(e) => e.stopPropagation()}
                    style={{
                      position: "absolute",
                      right: 0,
                      top: "calc(100% + 8px)",
                      minWidth: 240,
                      transformOrigin: "top right",
                      animation: "sb-menu .18s cubic-bezier(.16,1,.3,1) both",
                      background: C.card,
                      border: `1px solid ${C.border}`,
                      borderRadius: 14,
                      boxShadow: "0 18px 40px rgba(0,0,0,.18)",
                      padding: 6,
                      zIndex: 60,
                    }}
                  >
                    <div style={{ padding: "8px 12px 10px", borderBottom: `1px solid ${C.border}`, marginBottom: 4 }}>
                      <div style={{ fontSize: 13.5, fontWeight: 600, color: C.text }}>{sessionUser.name}</div>
                      <div style={{ fontSize: 11.5, color: C.muted, textTransform: "capitalize" }}>{sessionUser.label}</div>
                    </div>
                    {accountLinks.map((link, i) => {
                      const LinkIcon = ACCOUNT_ICONS[link.href] || LayoutDashboard;
                      return (
                      <a
                        key={link.href}
                        href={link.href}
                        onClick={(e) => { e.preventDefault(); setAccountOpen(false); appNavigate(link.href); }}
                        role="menuitem"
                        style={{ display: "flex", alignItems: "center", gap: 10, padding: "9px 12px", borderRadius: 9, fontSize: 13.5, color: C.text, textDecoration: "none", transition: "background .15s ease", animation: `sb-menu-item .2s ease ${0.03 + i * 0.035}s both` }}
                        onMouseEnter={(e) => { e.currentTarget.style.background = "var(--tint)"; }}
                        onMouseLeave={(e) => { e.currentTarget.style.background = "transparent"; }}
                      >
                        <LinkIcon size={15} style={{ color: C.muted }} /> {link.label}
                      </a>
                      );
                    })}
                    <button
                      role="menuitem"
                      onClick={signOut}
                      style={{ display: "flex", alignItems: "center", gap: 8, width: "100%", padding: "9px 12px", marginTop: 4, borderRadius: 9, fontSize: 13.5, color: C.red, background: "none", border: "none", borderTop: `1px solid ${C.border}`, cursor: "pointer", textAlign: "left" }}
                    >
                      <LogOut size={15} /> Logout
                    </button>
                  </div>
                )}
              </div>
            ) : (
              <>
            <button
              className="nav-ico hide-sm"
              onClick={() => { appNavigate("/signin"); }}
              style={{
                gap: 5,
                fontSize: 13.5,
                fontWeight: 500,
                padding: "8px 10px",
                width: "auto",
                display: siteSettings.navbar?.showLogin === false ? "none" : undefined,
              }}
            >
              <LogIn size={15} /> Login
            </button>
            <Btn
              solid
              size="sm"
              style={{ display: siteSettings.navbar?.showSignup === false ? "none" : undefined }}
              onClick={() => { appNavigate("/signup"); }}
            >
              <UserPlus size={14} /> Sign up
            </Btn>
              </>
            )}
            <button
              onClick={() => {
                appNavigate(sessionUser?.role === "seller" ? "/seller/add-product" : "/signup");
              }}
              className="sell-btn btn-ghost"
              style={{
                marginLeft: 6,
                padding: "8px 14px",
                borderRadius: 999,
                fontSize: 13,
                display: siteSettings.navbar?.showSell === false ? "none" : undefined,
              }}
            >
              <Tag size={13} /> Sell
            </button>
            <button
              className="menu-btn nav-ico"
              onClick={() => setMobile(!mobile)}
              aria-label="Menu"
              style={{ color: "var(--nfg)" }}
            >
              {mobile ? <X size={22} /> : <Menu size={22} />}
            </button>
          </div>
        </nav>

        {mobile && (
          <div className="mobile-menu">
            {CATEGORY_TREE.map((c) => (
              <button
                key={c.name}
                onClick={() => {
                  handleCategoryClick(c.name);
                  setMobile(false);
                }}
                style={{
                  display: "block",
                  width: "100%",
                  textAlign: "left",
                  padding: "11px 0",
                  background: "none",
                  border: "none",
                  color: C.muted,
                  fontSize: 14.5,
                  cursor: "pointer",
                }}
              >
                <span style={{ display: "inline-flex", alignItems: "center", gap: 9 }}>
                  <CatIcon name={c.icon} size={16} /> {c.name}
                  <span style={{ fontSize: 12, color: C.dim }}>({countFor(c.name)})</span>
                </span>
              </button>
            ))}
            {sessionUser ? (
              <div style={{ marginTop: 14, borderTop: `1px solid ${C.border}`, paddingTop: 10 }}>
                <div style={{ fontSize: 13, color: C.muted, marginBottom: 6 }}>Signed in as {sessionUser.name}</div>
                {accountLinks.map((link) => (
                  <a key={link.href} href={link.href} onClick={(e) => { e.preventDefault(); setMobile(false); appNavigate(link.href); }} style={{ display: "block", padding: "10px 0", fontSize: 14.5, color: C.text, textDecoration: "none" }}>
                    {link.label}
                  </a>
                ))}
                <button onClick={signOut} style={{ display: "block", padding: "10px 0", fontSize: 14.5, color: C.red, background: "none", border: "none", cursor: "pointer" }}>
                  Logout
                </button>
              </div>
            ) : (
            <div style={{ display: "flex", gap: 10, marginTop: 14 }}>
              <Btn
                onClick={() => { appNavigate("/signin"); }}
                style={{ flex: 1, justifyContent: "center" }}
              >
                Login
              </Btn>
              <Btn
                solid
                onClick={() => { appNavigate("/signup"); }}
                style={{ flex: 1, justifyContent: "center" }}
              >
                Sign up
              </Btn>
            </div>
            )}
          </div>
        )}
      </header>

      {/* ========== HERO — Professional ecommerce ========== */}
      <section className="loco-hero">
        <div className="loco-hero-video-wrap" aria-hidden>
          <video
            className="loco-hero-video"
            autoPlay
            muted
            loop
            playsInline
            poster={heroProducts[0]?.images?.[0] || FALLBACK_IMG}
          >
            <source
              src="https://assets.mixkit.co/videos/42640/42640-720.mp4"
              type="video/mp4"
            />
            <source
              src="https://cdn.coverr.co/videos/coverr-shopping-online-with-a-credit-card-5633/1080p.mp4"
              type="video/mp4"
            />
          </video>
          <div className="loco-hero-video-overlay" />
        </div>
        <div className="loco-hero-glow" aria-hidden />
        <div className="loco-hero-inner">
          <div className="loco-hero-content">
            <p className="loco-hero-kicker">Premium marketplace</p>
            <h1 className="loco-hero-title">
              Shop smarter.<br />Delivered near you.
            </h1>
            <p className="loco-hero-sub">
              Browse electronics, fashion and more from trusted sellers across Pakistan.
              Add to cart as a guest — sign in only when you are ready to buy.
            </p>
            <div className="loco-hero-actions">
              <button
                className="btn-grad"
                style={{ padding: "14px 28px", fontSize: 15, borderRadius: 999 }}
                onClick={() =>
                  document.getElementById("all-products")?.scrollIntoView({ behavior: reduced ? "auto" : "smooth" })
                }
              >
                Shop Now
              </button>
              <div className="loco-hero-loc">
                <MapPin size={14} />
                <select
                  value={location}
                  onChange={(e) => setLocation(e.target.value)}
                  aria-label="Select city"
                >
                  {["Islamabad", "Rawalpindi", "Lahore", "Karachi", "Peshawar", "Multan", "Faisalabad", "All"].map((city) => (
                    <option key={city} value={city}>{city}</option>
                  ))}
                </select>
              </div>
            </div>
            <div className="loco-hero-meta">
              <span>{products.length > 0 ? `${products.length}+ products` : "Live catalog"}</span>
              <span className="dot" />
              <span>Free guest cart</span>
              <span className="dot" />
              <span>Local pickup options</span>
            </div>
          </div>

          <div className="loco-hero-stage">
            {(() => {
              const list = heroProducts.length
                ? heroProducts
                : ([{ id: "fb", title: "Selbuy Marketplace", price: 0, images: [FALLBACK_IMG] }] as ApiProduct[]);
              const p = list[Math.min(heroSlide, list.length - 1)] || list[0];
              return (
                <div
                  key={p.id}
                  className="loco-hero-visual anim-float"
                  onClick={() => p.id !== "fb" && openDetail(p, null)}
                  style={{ cursor: p.id !== "fb" ? "pointer" : "default" }}
                >
                  <img
                    className="loco-hero-img"
                    src={p.images?.[0] || FALLBACK_IMG}
                    alt={p.title}
                    onError={(e) => {
                      (e.target as HTMLImageElement).src = FALLBACK_IMG;
                    }}
                  />
                  {p.id !== "fb" && (
                    <div className="loco-hero-product-tag">
                      <strong>{p.title}</strong>
                      <span>{formatPrice(p.is_auction ? p.current_bid || p.price : p.price)}</span>
                    </div>
                  )}
                </div>
              );
            })()}
            {heroProducts.length > 1 && (
              <div className="loco-hero-thumbs">
                {heroProducts.slice(0, 4).map((p, i) => (
                  <button
                    key={p.id}
                    type="button"
                    className={`loco-hero-thumb${i === heroSlide ? " active" : ""}`}
                    onClick={() => setHeroSlide(i)}
                  >
                    <img
                      src={p.images?.[0] || FALLBACK_IMG}
                      alt=""
                      onError={(e) => {
                        (e.target as HTMLImageElement).src = FALLBACK_IMG;
                      }}
                    />
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>
      </section>

      {/* ========== EDITORIAL BANNER ========== */}
      <section className="loco-editorial sec-anim-scale">
        <div className="loco-editorial-inner">
          <div className="loco-editorial-copy">
            <span className="eyebrow">Featured collection</span>
            <h2>Built for everyday<br />performance</h2>
            <p>
              Curated electronics and essentials designed for real life — better sound, smarter tools,
              and products that ship from sellers near you.
            </p>
            <div className="loco-editorial-stats">
              <div className="loco-editorial-stat">
                <strong>{products.length > 0 ? `${products.length}+` : "Live"}</strong>
                <span>Products</span>
              </div>
              <div className="loco-editorial-stat">
                <strong>Guest</strong>
                <span>Cart ready</span>
              </div>
              <div className="loco-editorial-stat">
                <strong>Local</strong>
                <span>Pickup options</span>
              </div>
            </div>
            <button
              className="btn-grad"
              style={{ padding: "13px 26px", fontSize: 14.5, borderRadius: 999 }}
              onClick={() =>
                document.getElementById("all-products")?.scrollIntoView({ behavior: reduced ? "auto" : "smooth" })
              }
            >
              Explore products
            </button>
          </div>
          <div className="loco-editorial-grid">
            {(newest.length ? newest : products).slice(0, 3).map((p) => (
              <button
                key={p.id}
                type="button"
                className="loco-editorial-item"
                onClick={() => openDetail(p, null)}
              >
                <img
                  src={p.images?.[0] || FALLBACK_IMG}
                  alt={p.title}
                  onError={(e) => {
                    (e.target as HTMLImageElement).src = FALLBACK_IMG;
                  }}
                />
                <span className="ed-cap">{p.title}</span>
              </button>
            ))}
          </div>
        </div>
      </section>

      {/* ========== RECOMMENDED ========== */}
      <section id="recommended" className="sec-anim-dissolve" style={{ padding: "36px 0 48px", position: "relative" }}>
        <div className="page-wide">
          {/* Promo strip */}
          <div className="section-promo">
            <div>
              <h3>Shop as a guest — cart stays with you</h3>
              <p>Add items, save favourites and explore deals without an account. Sign in only when you checkout.</p>
            </div>
            <button
              className="btn-grad"
              style={{ padding: "10px 18px", fontSize: 13, borderRadius: 999, flexShrink: 0 }}
              onClick={() => { appNavigate("/signup"); }}
            >
              Create free account
            </button>
          </div>

          <SectionHead
            eyebrow="Personalized"
            icon={<Sparkles size={22} style={{ color: "var(--accent)" }} />}
            title="Recommended for You"
            right={
              recSource && !recLoading ? (
                <span
                  style={{
                    fontSize: 12,
                    fontWeight: 700,
                    padding: "6px 14px",
                    borderRadius: 999,
                    background: ["trained_model", "hybrid", "als", "content", "selbuy_live_content"].includes(recSource)
                      ? "rgba(16,185,129,0.12)"
                      : "var(--tint)",
                    color: ["trained_model", "hybrid", "als", "content", "selbuy_live_content"].includes(recSource)
                      ? C.green
                      : C.dim,
                    border: `1px solid ${
                      ["trained_model", "hybrid", "als", "content", "selbuy_live_content"].includes(recSource)
                        ? "rgba(16,185,129,0.3)"
                        : C.border
                    }`,
                  }}
                >
                  {["trained_model", "hybrid", "als", "content", "selbuy_live_content"].includes(recSource)
                    ? "AI Model"
                    : recSource === "related" || recSource === "supabase_personalized"
                    ? "Based on activity"
                    : recSource === "popular" || recSource === "popular_fallback"
                    ? "Popular"
                    : recSource}
                </span>
              ) : undefined
            }
          />
          <div className="product-grid">
            {recLoading
              ? Array.from({ length: 4 }).map((_, i) => (
                  <SkeletonCard key={"rec-sk-" + i} />
                ))
              : recError && recommended.length === 0
              ? (
                <div role="status" style={{ gridColumn: "1 / -1", display: "flex", alignItems: "center", gap: 12, fontSize: 14, color: "#EF4444" }}>
                  <span>{recError}</span>
                  <button type="button" style={{ fontWeight: 600, textDecoration: "underline", background: "none", border: "none", cursor: "pointer", color: "inherit" }} onClick={() => void fetchRecommendations()}>
                    Try again
                  </button>
                </div>
              )
              : recommended.length === 0
              ? (
                <p style={{ gridColumn: "1 / -1", fontSize: 14, color: C.dim }}>
                  No recommendations yet. Browse or search products to build your recommendations.
                </p>
              )
              : recommended.slice(0, 8).map((p, i) => (
                  <Reveal key={"rec-" + p.id} delay={i * 0.04}>
                    {renderCard(p, recommendationReasonLabel)}
                  </Reveal>
                ))}
          </div>
        </div>
      </section>

      {/* ========== LIVE AUCTIONS ========== */}
      {BIDDING_ENABLED && !loading && auctionProducts.length > 0 && (
        <section id="liveauctions" className="sec-anim-stop" style={{ padding: "48px 0 40px", background: "var(--bg2)" }}>
          <div className="page-wide">
              <SectionHead
                eyebrow="Happening now"
                icon={
                  <span
                    style={{
                      width: 10,
                      height: 10,
                      borderRadius: "50%",
                      background: "var(--red)",
                      animation: "sb-pulse-red 1.3s infinite",
                    }}
                  />
                }
                title="Live Auctions"
              />
              <div className="product-grid">
                {auctionProducts.slice(0, 8).map((p, i) => (
                  <Reveal key={p.id} delay={i * 0.04}>
                    {renderCard(p)}
                  </Reveal>
                ))}
              </div>
          </div>
        </section>
      )}

      {/* ========== ALL PRODUCTS / SEARCH RESULTS ========== */}
      <section
        id="all-products"
        style={{
          padding: "48px 0 64px",
          position: "relative",
          background: C.bg2,
          minHeight: "50vh",
        }}
      >
        <div className="page-wide">
          {(() => {
            const showSidebar = Boolean(query.trim()) || filtersOpen;
            const heading = query.trim()
              ? <>Search results for &ldquo;{searchCorrection ? searchCorrection.corrected : query.trim()}&rdquo;</>
              : <>{selectedCategory ? selectedCategory : "All Products"}{selectedSub ? ` · ${selectedSub}` : ""}</>;
            const list = listedProducts;
            return (
              <>
                {/* Heading row */}
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-end", marginBottom: 22, flexWrap: "wrap", gap: 12 }}>
                  <div>
                    <div className="eyebrow">Marketplace</div>
                    <h2 className="h2" style={{ display: "block" }}>{heading}</h2>
                    <p style={{ margin: "6px 0 0", fontSize: 14, color: C.dim }}>
                      {loading ? "Loading…" : `${list.length} product${list.length === 1 ? "" : "s"} found`}
                      {query.trim() && (
                        <button
                          type="button"
                          onClick={() => { setSearchText(""); submitSearch(""); }}
                          style={{ marginLeft: 10, background: "none", border: "none", color: C.blue, cursor: "pointer", fontSize: 13, fontWeight: 600 }}
                        >
                          Clear search
                        </button>
                      )}
                    </p>
                    {searchCorrection && !loading && (
                      <p style={{ margin: "6px 0 0", fontSize: 13.5, color: C.dim }}>
                        Showing results for <strong style={{ color: C.text }}>{searchCorrection.corrected}</strong>.{" "}
                        <button
                          type="button"
                          onClick={() => setExactSearch(true)}
                          style={{ background: "none", border: "none", padding: 0, color: C.blue, cursor: "pointer", fontSize: 13.5, fontWeight: 600 }}
                        >
                          Search instead for &ldquo;{searchCorrection.original}&rdquo;
                        </button>
                      </p>
                    )}
                  </div>
                  <div style={{ display: "flex", alignItems: "flex-end", gap: 10, flexWrap: "wrap" }}>
                    {!query.trim() && (
                      <button
                        className="btn-ghost"
                        onClick={() => setFiltersOpen((o) => !o)}
                        style={{ padding: "10px 18px", borderRadius: 999, fontSize: 13 }}
                      >
                        <SlidersHorizontal size={15} />
                        {filtersOpen ? "Hide filters" : "Filters"}
                      </button>
                    )}
                    <label style={{ display: "flex", flexDirection: "column", gap: 4, fontSize: 12, color: C.dim }}>
                      Sort by
                      <select value={sortBy} onChange={(e) => setSortBy(e.target.value as typeof sortBy)} className="listing-input" style={{ width: 200 }}>
                        <option value="newest">Newest</option>
                        <option value="price_asc">Price: Low to High</option>
                        <option value="price_desc">Price: High to Low</option>
                        <option value="popular">Most viewed</option>
                      </select>
                    </label>
                    <div className="view-toggle" role="tablist" aria-label="View">
                      <button type="button" className={listView === "grid" ? "on" : ""} aria-label="Grid view" onClick={() => setListView("grid")}><LayoutGrid size={17} /></button>
                      <button type="button" className={listView === "list" ? "on" : ""} aria-label="List view" onClick={() => setListView("list")}><ListIcon size={17} /></button>
                    </div>
                  </div>
                </div>

                <div className={showSidebar ? "listing-layout" : undefined}>
                  {showSidebar && (
                    <aside className="listing-side" aria-label="Filters">
                      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", padding: "16px 18px" }}>
                        <strong style={{ fontSize: 16, color: C.text }}>Filters</strong>
                        <button type="button" onClick={() => { clearListingFilters(); clearCategory(); }} style={{ background: "none", border: "none", color: C.blue, fontWeight: 600, fontSize: 12.5, cursor: "pointer" }}>
                          Clear All
                        </button>
                      </div>

                      <div className="listing-sec">
                        <h4>Product Type</h4>
                        {([["", "Any"], ["new", "New"], ["used", "Used"]] as const).map(([v, label]) => (
                          <label key={label} className="listing-opt">
                            <input type="radio" name="f-condition" checked={fCondition === v} onChange={() => { setFCondition(v); setVisibleCount(12); }} /> {label}
                          </label>
                        ))}
                      </div>

                      <div className="listing-sec">
                        <h4>Seller Type</h4>
                        {([["", "Any"], ["business", "Business seller"], ["individual", "Individual seller"]] as const).map(([v, label]) => (
                          <label key={label} className="listing-opt">
                            <input type="radio" name="f-seller" checked={fSeller === v} onChange={() => { setFSeller(v); setVisibleCount(12); }} /> {label}
                          </label>
                        ))}
                      </div>

                      <div className="listing-sec">
                        <h4>Category</h4>
                        <select
                          className="listing-input"
                          value={selectedCategory || ""}
                          onChange={(e) => (e.target.value ? handleCategoryClick(e.target.value) : clearCategory())}
                        >
                          <option value="">All Categories</option>
                          {CATEGORY_TREE.map((c) => (
                            <option key={c.name} value={c.name}>{c.name} ({countFor(c.name)})</option>
                          ))}
                        </select>
                      </div>

                      <div className="listing-sec">
                        <h4>Price Range</h4>
                        <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                          <input className="listing-input" type="number" min={0} placeholder="Min" value={fMinDraft} onChange={(e) => setFMinDraft(e.target.value)} onKeyDown={(e) => e.key === "Enter" && applyPrice()} />
                          <span style={{ fontSize: 12, color: C.dim }}>to</span>
                          <input className="listing-input" type="number" min={0} placeholder="Max" value={fMaxDraft} onChange={(e) => setFMaxDraft(e.target.value)} onKeyDown={(e) => e.key === "Enter" && applyPrice()} />
                        </div>
                        <button type="button" className="btn-grad" onClick={applyPrice} style={{ width: "100%", marginTop: 12, padding: "11px 0", borderRadius: 10, fontWeight: 700 }}>
                          Apply
                        </button>
                      </div>

                      <div className="listing-sec">
                        <h4>Listing Options</h4>
                        <label className="listing-opt"><input type="checkbox" checked={fOnSale} onChange={(e) => setFOnSale(e.target.checked)} /> On Sale</label>
                        <label className="listing-opt"><input type="checkbox" checked={fBuyNow} onChange={(e) => setFBuyNow(e.target.checked)} /> Buy Now</label>
                        {BIDDING_ENABLED && <label className="listing-opt"><input type="checkbox" checked={fAuctions} onChange={(e) => setFAuctions(e.target.checked)} /> Live Auctions</label>}
                      </div>
                    </aside>
                  )}

                  <div style={{ minWidth: 0 }}>
                    {!loading && error && <div className="notice">{error}</div>}

                    {loading && (
                      <div className="product-grid">
                        {Array.from({ length: 8 }).map((_, i) => (
                          <SkeletonCard key={"sk-" + i} />
                        ))}
                      </div>
                    )}

                    {!loading && !error && list.length === 0 && (
                      <div style={{ textAlign: "center", padding: "64px 20px", color: C.muted, background: C.card, border: `1px solid ${C.border}`, borderRadius: 20, boxShadow: "var(--shadow-sm)" }}>
                        <Package size={42} style={{ marginBottom: 12, opacity: 0.55, color: "var(--accent)" }} />
                        <p style={{ fontSize: 15, margin: 0 }}>
                          No products found
                          {query.trim() ? ` for “${query.trim()}”` : ""}
                          {selectedCategory ? ` in ${selectedCategory}` : ""}.
                        </p>
                        {(filtersActive || selectedCategory) && (
                          <button className="btn-ghost" onClick={() => { clearListingFilters(); clearCategory(); }} style={{ marginTop: 16, padding: "10px 20px", borderRadius: 999 }}>
                            Clear filters
                          </button>
                        )}
                      </div>
                    )}

                    {!loading && list.length > 0 && listView === "grid" && (
                      <div className="product-grid">
                        {list.slice(0, visibleCount).map((p, i) => (
                          <Reveal key={"all-" + p.id} delay={Math.min(i * 0.02, 0.18)}>
                            {renderCard(p)}
                          </Reveal>
                        ))}
                      </div>
                    )}

                    {!loading && list.length > 0 && listView === "list" && (
                      <div className="listing-list">
                        {list.slice(0, visibleCount).map((p) => {
                          const price = p.is_auction ? p.current_bid || p.price : p.price;
                          return (
                            <div
                              key={"row-" + p.id}
                              className="listing-row"
                              onClick={(e) => {
                                void trackRecommendationSignal("click", String(p.id));
                                openDetail(p, (e.currentTarget as HTMLElement).getBoundingClientRect());
                              }}
                            >
                              <img
                                src={p.images?.[0] || FALLBACK_IMG}
                                alt=""
                                style={{ width: 120, height: 96, objectFit: "cover", borderRadius: 12, flexShrink: 0 }}
                                onError={(e) => { (e.target as HTMLImageElement).src = FALLBACK_IMG; }}
                              />
                              <div style={{ flex: 1, minWidth: 0 }}>
                                <div style={{ fontWeight: 700, fontSize: 15, color: C.text, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{p.title}</div>
                                <div style={{ fontSize: 12.5, color: C.dim, marginTop: 4 }}>
                                  {[p.category, displayCondition(p.condition), p.location, p.is_auction ? "Auction" : null].filter(Boolean).join(" · ")}
                                </div>
                                <div style={{ marginTop: 8, display: "flex", alignItems: "baseline", gap: 8 }}>
                                  <span className="price" style={{ fontSize: 18, color: C.text }}>{formatPrice(price)}</span>
                                  {p.old_price && !p.is_auction && p.old_price > p.price && (
                                    <span style={{ fontSize: 12.5, color: C.dim, textDecoration: "line-through" }}>{formatPrice(p.old_price)}</span>
                                  )}
                                </div>
                              </div>
                              <div style={{ display: "flex", flexDirection: "column", gap: 8, flexShrink: 0 }} onClick={(e) => e.stopPropagation()}>
                                {p.is_auction ? (
                                  <Btn solid size="sm" onClick={() => openBidding(p)}>Place bid</Btn>
                                ) : (
                                  <Btn solid size="sm" onClick={() => addToCart(p)}>Add to cart</Btn>
                                )}
                                <button
                                  type="button"
                                  className="btn-ghost"
                                  onClick={() => void saveToWishlist(String(p.id))}
                                  style={{ padding: "7px 12px", borderRadius: 10, fontSize: 12.5, color: savedIds.has(String(p.id)) ? "#EF4444" : undefined }}
                                >
                                  <Heart size={14} fill={savedIds.has(String(p.id)) ? "currentColor" : "none"} /> {savedIds.has(String(p.id)) ? "Saved" : "Save"}
                                </button>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    )}

                    {!loading && visibleCount < list.length && (
                      <div style={{ textAlign: "center", marginTop: 36 }}>
                        <AutoLoadMore key={visibleCount} onLoad={() => setVisibleCount((c) => c + 12)} />
                        <p style={{ fontSize: 12.5, color: C.dim, marginTop: 12, marginBottom: 0 }}>
                          Showing {Math.min(visibleCount, list.length)} of {list.length} products
                        </p>
                      </div>
                    )}
                  </div>
                </div>
              </>
            );
          })()}
        </div>
      </section>

      {/* ========== SELL PROMO (OLX-style) ========== */}
      <section className="sell-promo">
        <div className="sell-promo-inner">
          <div className="sell-promo-copy">
            <span className="kicker">Sell on Selbuy</span>
            <h3>Turn unused items into cash</h3>
            <p>
              List products in minutes. Reach buyers near you with guest-friendly browsing and a cart that follows them until checkout.
            </p>
            <div className="sell-promo-actions">
              <button
                type="button"
                className="btn-white"
                onClick={() => { appNavigate("/signup"); }}
              >
                Start selling
              </button>
              <button
                type="button"
                className="btn-outline-white"
                onClick={() =>
                  document.getElementById("all-products")?.scrollIntoView({ behavior: reduced ? "auto" : "smooth" })
                }
              >
                Browse marketplace
              </button>
            </div>
          </div>
          <div className="sell-promo-visual">
            <img
              src={(newest[0] || products[0])?.images?.[0] || FALLBACK_IMG}
              alt="Sell on Selbuy"
              onError={(e) => {
                (e.target as HTMLImageElement).src = FALLBACK_IMG;
              }}
            />
          </div>
        </div>
      </section>

      {/* ========== FOOTER ========== */}
      <footer
        className="scope-ink"
        style={{
          background: theme === "dark" ? "#0B0B0F" : "#0F172A",
          padding: "56px 0 28px",
          borderTop: "1px solid rgba(255,255,255,.06)",
          display: siteSettings.footer?.enabled === false ? "none" : undefined,
        }}
      >
        <div className="page-wide">
          <div
            style={{
              display: "flex",
              justifyContent: "space-between",
              gap: 32,
              flexWrap: "wrap",
              marginBottom: 32,
            }}
          >
            <div style={{ maxWidth: 280 }}>
              <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 12 }}>
                <div
                  style={{
                    width: 28,
                    height: 28,
                    borderRadius: 8,
                    background: "var(--accent-grad)",
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                  }}
                >
                  <Zap size={14} color="currentColor" style={{ color: "var(--on-accent)" }} />
                </div>
                <span
                  style={{
                    fontFamily: "'Plus Jakarta Sans', sans-serif",
                    fontWeight: 800,
                    fontSize: 17,
                    color: "#F1F5F9",
                  }}
                >
                  {siteSettings.company?.name || siteSettings.systemName || "Selbuy"}
                </span>
              </div>
              <p style={{ fontSize: 13.5, color: "#94A3B8", lineHeight: 1.6, margin: 0 }}>
                {siteSettings.footer?.description ||
                  "Guest-first marketplace. Browse freely, cart carries over when you sign in."}
              </p>
            </div>
            <div style={{ display: "flex", gap: 48, flexWrap: "wrap" }}>
              {[
                {
                  t: "Shop",
                  links: [
                    { l: "All products", h: "#all-products" },
                    ...(BIDDING_ENABLED ? [{ l: "Live auctions", h: "#liveauctions" }] : []),
                    { l: "Recommended", h: "#recommended" },
                  ],
                },
                {
                  t: "Account",
                  links: [
                    { l: "Sign in", h: "/signin" },
                    { l: "Sign up", h: "/signup" },
                    { l: "Sell product", h: "/signup" },
                  ],
                },
                {
                  t: "Support",
                  links: [
                    { l: "Help", h: "#" },
                    { l: "Safety", h: "#" },
                    { l: "Contact", h: "#" },
                  ],
                },
              ].map((col) => (
                <div key={col.t}>
                  <div
                    style={{
                      fontSize: 11,
                      fontWeight: 700,
                      color: "#64748B",
                      marginBottom: 12,
                      letterSpacing: "0.1em",
                      textTransform: "uppercase",
                    }}
                  >
                    {col.t}
                  </div>
                  {col.links.map((x) => (
                    <a
                      key={x.l}
                      href={x.h}
                      style={{
                        display: "block",
                        fontSize: 13.5,
                        color: "#94A3B8",
                        marginBottom: 8,
                        transition: "color .15s",
                      }}
                      onMouseEnter={(e) => (e.currentTarget.style.color = "#fff")}
                      onMouseLeave={(e) => (e.currentTarget.style.color = "")}
                    >
                      {x.l}
                    </a>
                  ))}
                </div>
              ))}
            </div>
          </div>
          <div
            style={{
              borderTop: "1px solid rgba(148,163,184,.12)",
              paddingTop: 16,
              display: "flex",
              justifyContent: "space-between",
              fontSize: 12,
              color: "#64748B",
              flexWrap: "wrap",
              gap: 8,
            }}
          >
            <span>© {new Date().getFullYear()} {siteSettings.company?.name || siteSettings.systemName || "Selbuy"}</span>
            <span>{BIDDING_ENABLED ? "Browse free · Login to buy / bid / sell" : "Browse free · Login to buy / sell"}</span>
          </div>
        </div>
      </footer>
    </div>
  );
}
