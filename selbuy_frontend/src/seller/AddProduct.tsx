import React, { useEffect, useRef, useState, useCallback, useMemo } from "react";
import { displayCondition } from "../lib/condition";
import { appNavigate } from "../lib/navigation";
import { API_BASE } from "../lib/api";
import {
  Search,
  Heart,
  Mic,
  Sparkles,
  Gavel,
  MapPin,
  Star,
  Zap,
  Eye,
  TrendingUp,
  Menu,
  X,
  ChevronRight,
  LogIn,
  UserPlus,
  SlidersHorizontal,
  Store,
  Bell,
  Tag,
  Flame,
  Navigation,
  Package,
  ChevronDown,
  ShoppingCart,
  Plus,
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
  ShieldCheck,
  RefreshCw,
} from "lucide-react";

/* ============================================================
   SELBUY — Product-First Marketplace (Professional Edition)
   Dark · Glass · Hero Video · Categories · Auth Gates
   ============================================================ */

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

function Reveal({ children, delay = 0 }: { children: React.ReactNode; delay?: number }) {
  const [ref, v] = useReveal();
  return (
    <div
      ref={ref}
      style={{
        opacity: v ? 1 : 0,
        transform: v ? "translateY(0)" : "translateY(20px)",
        transition: `opacity 0.6s cubic-bezier(0.16,1,0.3,1) ${delay}s, transform 0.6s cubic-bezier(0.16,1,0.3,1) ${delay}s`,
      }}
    >
      {children}
    </div>
  );
}

/* ---------- Design Tokens ---------- */
const C = {
  bg: "#05080F",
  bg2: "#0A101C",
  card: "rgba(18, 26, 43, 0.78)",
  cardSolid: "#121A2B",
  border: "rgba(148, 163, 184, 0.12)",
  borderH: "rgba(96, 165, 250, 0.45)",
  text: "#F8FAFC",
  muted: "#94A3B8",
  dim: "#64748B",
  blue: "#3B82F6",
  cyan: "#22D3EE",
  purple: "#8B5CF6",
  red: "#EF4444",
  gold: "#F59E0B",
  green: "#10B981",
  orange: "#F97316",
  white: "#FFFFFF",
};

const VIDEO_HERO = "/images/videos/bg3.mp4";
const FALLBACK_IMG =
  "https://images.unsplash.com/photo-1441986300917-64674bd600d8?w=600&q=80";

/* Hierarchical categories */
const CATEGORY_TREE = [
  { name: "Mobiles & Tablets", icon: "phone", subs: ["Mobile Phones", "Tablets", "Mobile Accessories", "Smart Watches"] },
  { name: "Laptops & Computers", icon: "laptop", subs: ["Laptops", "Desktops", "Computer Accessories", "Monitors", "Storage"] },
  { name: "Electronics", icon: "cpu", subs: ["Headphones & Headsets", "Speakers", "Cameras", "TV & Home Appliances", "Wearables"] },
  { name: "Fashion", icon: "shirt", subs: ["Men's Fashion", "Women's Fashion", "Shoes", "Bags", "Watches & Jewellery"] },
  { name: "Vehicles", icon: "car", subs: ["Cars", "Motorbikes", "Spare Parts", "Bicycles"] },
  { name: "Home & Living", icon: "home", subs: ["Furniture", "Kitchen", "Home Decor", "Appliances"] },
  { name: "Sports & Outdoor", icon: "dumbbell", subs: ["Sports Equipment", "Fitness", "Outdoor Gear"] },
  { name: "Gaming", icon: "game", subs: ["Consoles", "Games", "Gaming Accessories", "PC Gaming"] },
  { name: "Cameras", icon: "camera", subs: ["DSLR", "Mirrorless", "Lenses", "Action Cameras"] },
  { name: "Watches", icon: "watch", subs: ["Luxury Watches", "Smart Watches", "Casual Watches"] },
  { name: "Accessories", icon: "bag", subs: ["Bags", "Wallets", "Sunglasses", "Belts"] },
  { name: "Books & Others", icon: "book", subs: ["Books", "Stationery", "Collectibles", "Other"] },
];

function CatIcon({ name, size = 22 }: { name: string; size?: number }) {
  const props = { size, color: "#22D3EE", strokeWidth: 1.75 };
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
  seller?: { id: string; name: string; email?: string };
  current_bid?: number;
  bidders?: number;
  ends_in_sec?: number;
}

function formatPrice(n: number) {
  return `Rs. ${Number(n || 0).toLocaleString("en-PK")}`;
}

/* ---------- Auth Modal ---------- */
/* Auth is handled via dedicated /signin and /signup pages — no modal form */

/* ---------- Product Detail Modal ---------- */
function ProductDetail({
  product,
  onClose,
  onBuy,
  onCart,
  onBid,
}: {
  product: ApiProduct | null;
  onClose: () => void;
  onBuy: () => void;
  onCart: () => void;
  onBid?: () => void;
}) {
  const [imgIdx, setImgIdx] = useState(0);
  if (!product) return null;

  const images = product.images?.length ? product.images : [FALLBACK_IMG];
  const isAuction = !!product.is_auction;
  const price = isAuction ? product.current_bid || product.price : product.price;
  const discount =
    product.old_price && product.old_price > product.price
      ? Math.round(((product.old_price - product.price) / product.old_price) * 100)
      : 0;

  return (
    <div
      role="dialog"
      aria-modal="true"
      style={{
        position: "fixed",
        inset: 0,
        zIndex: 250,
        background: "rgba(5,8,15,0.9)",
        backdropFilter: "blur(14px)",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        padding: 16,
        overflowY: "auto",
      }}
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        style={{
          background: C.bg2,
          border: `1px solid ${C.border}`,
          borderRadius: 20,
          maxWidth: 920,
          width: "100%",
          maxHeight: "92vh",
          overflowY: "auto",
          boxShadow: "0 36px 72px rgba(0,0,0,0.55)",
          display: "grid",
          gridTemplateColumns: "1fr 1fr",
          gap: 0,
        }}
        className="detail-grid"
      >
        {/* Left — images */}
        <div style={{ padding: 22, borderRight: `1px solid ${C.border}` }}>
          <div
            style={{
              position: "relative",
              borderRadius: 14,
              overflow: "hidden",
              background: "#0f172a",
              aspectRatio: "1",
              marginBottom: 14,
            }}
          >
            <img
              src={images[imgIdx] || FALLBACK_IMG}
              alt={product.title}
              onError={(e) => {
                (e.target as HTMLImageElement).src = FALLBACK_IMG;
              }}
              style={{ width: "100%", height: "100%", objectFit: "cover" }}
            />
            {isAuction && (
              <span
                style={{
                  position: "absolute",
                  top: 12,
                  left: 12,
                  background: C.red,
                  color: "#fff",
                  fontSize: 11,
                  fontWeight: 700,
                  padding: "5px 11px",
                  borderRadius: 8,
                  letterSpacing: "0.02em",
                }}
              >
                LIVE AUCTION
              </span>
            )}
          </div>
          {images.length > 1 && (
            <div style={{ display: "flex", gap: 8, overflowX: "auto" }}>
              {images.map((src, i) => (
                <button
                  key={i}
                  onClick={() => setImgIdx(i)}
                  style={{
                    width: 66,
                    height: 66,
                    borderRadius: 10,
                    border: `2px solid ${i === imgIdx ? C.cyan : C.border}`,
                    padding: 0,
                    overflow: "hidden",
                    cursor: "pointer",
                    flexShrink: 0,
                    background: "none",
                  }}
                >
                  <img src={src} alt="" style={{ width: "100%", height: "100%", objectFit: "cover" }} />
                </button>
              ))}
            </div>
          )}
        </div>

        {/* Right — info */}
        <div style={{ padding: 28, position: "relative" }}>
          <button
            onClick={onClose}
            aria-label="Close"
            style={{
              position: "absolute",
              top: 16,
              right: 16,
              background: "rgba(15,23,42,0.7)",
              border: `1px solid ${C.border}`,
              borderRadius: 10,
              width: 36,
              height: 36,
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              color: C.muted,
              cursor: "pointer",
            }}
          >
            <X size={18} />
          </button>

          <div style={{ fontSize: 12.5, color: C.dim, marginBottom: 8, letterSpacing: "0.01em" }}>
            {product.category || "Product"}
            {product.condition ? ` · ${displayCondition(product.condition)}` : ""}
          </div>
          <h2
            style={{
              fontFamily: "'Plus Jakarta Sans', sans-serif",
              fontSize: 22,
              fontWeight: 750,
              color: C.white,
              margin: "0 0 14px",
              lineHeight: 1.3,
              paddingRight: 40,
            }}
          >
            {product.title}
          </h2>

          {product.rating != null && (
            <div style={{ display: "flex", alignItems: "center", gap: 6, marginBottom: 16 }}>
              <Star size={14} fill={C.gold} color={C.gold} />
              <span style={{ color: C.gold, fontWeight: 600, fontSize: 14 }}>{product.rating}</span>
              {product.views != null && (
                <span style={{ color: C.dim, fontSize: 13, marginLeft: 8 }}>
                  · {product.views.toLocaleString()} views
                </span>
              )}
            </div>
          )}

          <div style={{ marginBottom: 20 }}>
            <div style={{ fontSize: 28, fontWeight: 800, color: C.cyan, fontFamily: "monospace", letterSpacing: "-0.02em" }}>
              {formatPrice(price)}
            </div>
            {product.old_price && !isAuction && (
              <div style={{ display: "flex", alignItems: "center", gap: 8, marginTop: 5 }}>
                <span style={{ fontSize: 14, color: C.dim, textDecoration: "line-through" }}>
                  {formatPrice(product.old_price)}
                </span>
                {discount > 0 && (
                  <span
                    style={{
                      fontSize: 12,
                      fontWeight: 700,
                      background: "rgba(249,115,22,0.18)",
                      color: C.orange,
                      padding: "3px 9px",
                      borderRadius: 6,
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
              <MapPin size={14} color={C.cyan} /> {product.location || "Pakistan"}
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
                lineHeight: 1.65,
                margin: "0 0 22px",
                maxHeight: 130,
                overflowY: "auto",
              }}
            >
              {product.description}
            </p>
          )}

          {isAuction ? (
            <button onClick={onBid} style={primaryBtnStyle}>
              Place Bid <Gavel size={16} />
            </button>
          ) : (
            <>
              <button onClick={onBuy} style={primaryBtnStyle}>
                <ShoppingCart size={16} /> Buy Now
              </button>
              <button
                onClick={onCart}
                style={{
                  width: "100%",
                  padding: 13,
                  borderRadius: 12,
                  border: `1px solid ${C.borderH}`,
                  background: "rgba(59,130,246,0.1)",
                  color: C.cyan,
                  fontWeight: 650,
                  fontSize: 14.5,
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  gap: 8,
                  cursor: "pointer",
                  marginTop: 10,
                }}
              >
                <Plus size={16} /> Add to Cart
              </button>
            </>
          )}

          <p style={{ fontSize: 12, color: C.dim, textAlign: "center", margin: "14px 0 0" }}>
            Login required to buy / cart / bid
          </p>
        </div>
      </div>
      <style>{`
        @media (max-width: 720px) {
          .detail-grid { grid-template-columns: 1fr !important; }
          .detail-grid > div:first-child { border-right: none !important; border-bottom: 1px solid ${C.border}; }
        }
      `}</style>
    </div>
  );
}

const primaryBtnStyle: React.CSSProperties = {
  width: "100%",
  padding: 14,
  borderRadius: 12,
  border: "none",
  background: "linear-gradient(135deg, #1D4ED8, #3B82F6)",
  color: "#fff",
  fontWeight: 700,
  fontSize: 15,
  display: "flex",
  alignItems: "center",
  justifyContent: "center",
  gap: 8,
  cursor: "pointer",
  transition: "transform 0.15s, box-shadow 0.2s",
};

/* ---------- Button ---------- */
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
  const [h, setH] = useState(false);
  const pad = size === "sm" ? "8px 16px" : size === "lg" ? "14px 28px" : "11px 22px";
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
      onMouseEnter={() => setH(true)}
      onMouseLeave={() => setH(false)}
      style={{
        display: "inline-flex",
        alignItems: "center",
        gap: 8,
        padding: pad,
        borderRadius: 11,
        fontSize: fs,
        fontWeight: 650,
        fontFamily: "'Inter', sans-serif",
        textDecoration: "none",
        transition: "all 0.22s ease",
        cursor: "pointer",
        ...(solid
          ? {
              background: h
                ? "linear-gradient(135deg, #2563EB, #3B82F6)"
                : "linear-gradient(135deg, #1D4ED8, #3B82F6)",
              color: C.white,
              boxShadow: h ? "0 10px 28px rgba(59,130,246,0.4)" : "0 5px 16px rgba(59,130,246,0.28)",
              transform: h ? "translateY(-1px)" : "none",
            }
          : {
              background: h ? "rgba(59,130,246,0.14)" : "rgba(15,23,42,0.55)",
              color: h ? C.cyan : C.muted,
              border: `1px solid ${h ? C.borderH : C.border}`,
            }),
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
  onBuy,
  onBid,
  onOpen,
}: {
  product: ApiProduct;
  onSave: () => void;
  onBuy: () => void;
  onBid?: () => void;
  onOpen?: () => void;
}) {
  const [h, setH] = useState(false);
  const img = product.images?.[0] || FALLBACK_IMG;
  const isAuction = !!product.is_auction;
  const price = isAuction ? product.current_bid || product.price : product.price;
  const discount =
    product.old_price && product.old_price > product.price
      ? Math.round(((product.old_price - product.price) / product.old_price) * 100)
      : 0;

  return (
    <div
      onMouseEnter={() => setH(true)}
      onMouseLeave={() => setH(false)}
      onClick={() => onOpen?.()}
      style={{
        background: C.card,
        border: `1px solid ${h ? C.borderH : C.border}`,
        borderRadius: 16,
        overflow: "hidden",
        transition: "all 0.28s cubic-bezier(0.16,1,0.3,1)",
        transform: h ? "translateY(-5px)" : "none",
        boxShadow: h ? "0 20px 40px rgba(0,0,0,0.42)" : "0 6px 16px rgba(0,0,0,0.22)",
        cursor: "pointer",
        height: "100%",
        display: "flex",
        flexDirection: "column",
      }}
    >
      <div style={{ position: "relative", height: 178, overflow: "hidden", background: "#0f172a", flexShrink: 0 }}>
        <img
          src={img}
          alt={product.title}
          loading="lazy"
          onError={(e) => {
            (e.target as HTMLImageElement).src = FALLBACK_IMG;
          }}
          style={{
            width: "100%",
            height: "100%",
            objectFit: "cover",
            transform: h ? "scale(1.06)" : "scale(1)",
            transition: "transform 0.45s cubic-bezier(0.16,1,0.3,1)",
          }}
        />
        {product.condition && (
          <span
            style={{
              position: "absolute",
              top: 10,
              left: 10,
              fontSize: 10.5,
              fontWeight: 600,
              background: "rgba(0,0,0,0.7)",
              color: C.white,
              padding: "4px 9px",
              borderRadius: 7,
              backdropFilter: "blur(4px)",
            }}
          >
            {displayCondition(product.condition)}
          </span>
        )}
        {isAuction && (
          <span
            style={{
              position: "absolute",
              top: 10,
              left: product.condition ? 82 : 10,
              fontSize: 10.5,
              fontWeight: 700,
              background: C.red,
              color: C.white,
              padding: "4px 9px",
              borderRadius: 7,
              display: "flex",
              alignItems: "center",
              gap: 5,
            }}
          >
            <span
              style={{
                width: 5,
                height: 5,
                borderRadius: "50%",
                background: C.white,
                animation: "pulse 1.3s infinite",
              }}
            />
            LIVE
          </span>
        )}
        {discount > 0 && !isAuction && (
          <span
            style={{
              position: "absolute",
              bottom: 10,
              left: 10,
              fontSize: 11.5,
              fontWeight: 700,
              background: C.orange,
              color: C.white,
              padding: "4px 9px",
              borderRadius: 7,
            }}
          >
            -{discount}%
          </span>
        )}
        <button
          onClick={(e) => {
            e.stopPropagation();
            onSave();
          }}
          aria-label="Save"
          style={{
            position: "absolute",
            top: 10,
            right: 10,
            width: 34,
            height: 34,
            borderRadius: "50%",
            border: "none",
            background: "rgba(0,0,0,0.6)",
            color: C.white,
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            cursor: "pointer",
            backdropFilter: "blur(4px)",
            transition: "background 0.2s",
          }}
        >
          <Heart size={14} />
        </button>
      </div>

      <div style={{ padding: "14px 15px 15px", display: "flex", flexDirection: "column", flex: 1 }}>
        <div style={{ display: "flex", alignItems: "center", gap: 5, fontSize: 11.5, color: C.dim, marginBottom: 5 }}>
          <Store size={12} />
          <span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", maxWidth: 130 }}>
            {product.seller?.name || "Seller"}
          </span>
        </div>
        <h4
          style={{
            fontSize: 14.5,
            fontWeight: 650,
            color: C.white,
            margin: "0 0 8px",
            fontFamily: "'Plus Jakarta Sans', sans-serif",
            lineHeight: 1.35,
            display: "-webkit-box",
            WebkitLineClamp: 2,
            WebkitBoxOrient: "vertical",
            overflow: "hidden",
            minHeight: 39,
          }}
        >
          {product.title}
        </h4>
        <div style={{ display: "flex", alignItems: "center", gap: 7, marginBottom: 7 }}>
          <span style={{ fontSize: 15.5, fontWeight: 700, color: C.cyan, fontFamily: "monospace" }}>
            {formatPrice(price)}
          </span>
          {product.old_price && !isAuction && (
            <span style={{ fontSize: 12.5, color: C.dim, textDecoration: "line-through" }}>
              {formatPrice(product.old_price)}
            </span>
          )}
          {product.rating != null && (
            <span
              style={{
                marginLeft: "auto",
                fontSize: 11.5,
                color: C.gold,
                display: "flex",
                alignItems: "center",
                gap: 3,
              }}
            >
              <Star size={11} fill={C.gold} /> {product.rating}
            </span>
          )}
        </div>
        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            fontSize: 11.5,
            color: C.dim,
            marginBottom: 12,
          }}
        >
          <span style={{ display: "flex", alignItems: "center", gap: 3 }}>
            <MapPin size={12} /> {product.location || "Pakistan"}
          </span>
          {product.views != null && (
            <span style={{ display: "flex", alignItems: "center", gap: 3 }}>
              <Eye size={12} /> {product.views.toLocaleString()}
            </span>
          )}
        </div>

        <div style={{ marginTop: "auto" }}>
          {isAuction ? (
            <button
              onClick={(e) => {
                e.stopPropagation();
                onBid?.();
              }}
              style={{
                width: "100%",
                padding: 10,
                borderRadius: 10,
                border: "none",
                background: "linear-gradient(135deg, #1D4ED8, #3B82F6)",
                color: C.white,
                fontWeight: 700,
                fontSize: 13,
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                gap: 6,
                cursor: "pointer",
              }}
            >
              Place Bid <Gavel size={13} />
            </button>
          ) : (
            <div style={{ display: "flex", gap: 8 }}>
              <button
                onClick={(e) => {
                  e.stopPropagation();
                  onBuy();
                }}
                style={{
                  flex: 1,
                  padding: 10,
                  borderRadius: 10,
                  border: "none",
                  background: "linear-gradient(135deg, #1D4ED8, #3B82F6)",
                  color: C.white,
                  fontWeight: 650,
                  fontSize: 13,
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  gap: 5,
                  cursor: "pointer",
                }}
              >
                <ShoppingCart size={13} /> Buy
              </button>
              <button
                onClick={(e) => {
                  e.stopPropagation();
                  onSave();
                }}
                aria-label="Save"
                style={{
                  padding: "10px 13px",
                  borderRadius: 10,
                  border: `1px solid ${C.border}`,
                  background: "rgba(15,23,42,0.55)",
                  color: C.muted,
                  cursor: "pointer",
                }}
              >
                <Heart size={14} />
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

/* ---------- Skeleton Card ---------- */
function SkeletonCard() {
  return (
    <div
      style={{
        background: C.card,
        border: `1px solid ${C.border}`,
        borderRadius: 16,
        overflow: "hidden",
      }}
    >
      <div style={{ height: 178, background: "rgba(30,41,59,0.6)" }} />
      <div style={{ padding: 14 }}>
        <div style={{ height: 12, width: "40%", background: "rgba(30,41,59,0.7)", borderRadius: 4, marginBottom: 10 }} />
        <div style={{ height: 16, width: "85%", background: "rgba(30,41,59,0.7)", borderRadius: 4, marginBottom: 8 }} />
        <div style={{ height: 16, width: "55%", background: "rgba(30,41,59,0.7)", borderRadius: 4, marginBottom: 12 }} />
        <div style={{ height: 36, background: "rgba(30,41,59,0.6)", borderRadius: 10 }} />
      </div>
    </div>
  );
}

/* ---------- Filters Panel (Section 17) ---------- */
function FiltersPanel({
  open,
  onClose,
  selectedCategory,
  selectedSub,
  onCategory,
  onSub,
  location,
  onLocation,
  condition,
  onCondition,
  minPrice,
  onMinPrice,
  maxPrice,
  onMaxPrice,
  productType,
  onProductType,
  sortBy,
  onSortBy,
  onApply,
  onReset,
}: {
  open: boolean;
  onClose: () => void;
  selectedCategory: string | null;
  selectedSub: string | null;
  onCategory: (v: string | null) => void;
  onSub: (v: string | null) => void;
  location: string;
  onLocation: (v: string) => void;
  condition: string | null;
  onCondition: (v: string | null) => void;
  minPrice: string;
  onMinPrice: (v: string) => void;
  maxPrice: string;
  onMaxPrice: (v: string) => void;
  productType: "all" | "buy" | "auction";
  onProductType: (v: "all" | "buy" | "auction") => void;
  sortBy: string;
  onSortBy: (v: string) => void;
  onApply: () => void;
  onReset: () => void;
}) {
  if (!open) return null;

  const chipStyle = (active: boolean): React.CSSProperties => ({
    padding: "7px 13px",
    borderRadius: 9,
    border: `1px solid ${active ? C.borderH : C.border}`,
    background: active ? "rgba(59,130,246,0.16)" : "rgba(5,11,20,0.55)",
    color: active ? C.cyan : C.muted,
    fontSize: 13,
    fontWeight: 600,
    cursor: "pointer",
    transition: "all 0.15s",
  });

  const label: React.CSSProperties = {
    fontSize: 12,
    fontWeight: 650,
    color: C.dim,
    textTransform: "uppercase",
    letterSpacing: "0.04em",
    marginBottom: 10,
    display: "block",
  };

  const inputStyle: React.CSSProperties = {
    background: "rgba(5,11,20,0.6)",
    border: `1px solid ${C.border}`,
    borderRadius: 9,
    color: C.white,
    fontSize: 13.5,
    padding: "9px 12px",
    width: "100%",
    outline: "none",
  };

  const subOptions = selectedCategory
    ? CATEGORY_TREE.find((c) => c.name === selectedCategory)?.subs || []
    : [];

  return (
    <div
      role="dialog"
      aria-modal="true"
      onClick={onClose}
      style={{
        position: "fixed",
        inset: 0,
        zIndex: 240,
        background: "rgba(5,8,15,0.72)",
        backdropFilter: "blur(6px)",
        display: "flex",
        justifyContent: "flex-end",
      }}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        style={{
          width: "min(380px, 100%)",
          height: "100%",
          background: C.bg2,
          borderLeft: `1px solid ${C.border}`,
          padding: "22px 22px 100px",
          overflowY: "auto",
          boxShadow: "-24px 0 48px rgba(0,0,0,0.5)",
        }}
      >
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 22 }}>
          <h3 style={{ margin: 0, fontFamily: "'Plus Jakarta Sans', sans-serif", fontSize: 18, fontWeight: 700, color: C.white }}>
            Filters
          </h3>
          <button
            onClick={onClose}
            aria-label="Close filters"
            style={{
              background: "rgba(15,23,42,0.7)",
              border: `1px solid ${C.border}`,
              borderRadius: 10,
              width: 32,
              height: 32,
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              color: C.muted,
              cursor: "pointer",
            }}
          >
            <X size={16} />
          </button>
        </div>

        {/* Category */}
        <div style={{ marginBottom: 22 }}>
          <span style={label}>Category</span>
          <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
            <button style={chipStyle(!selectedCategory)} onClick={() => { onCategory(null); onSub(null); }}>
              All
            </button>
            {CATEGORY_TREE.map((c) => (
              <button
                key={c.name}
                style={chipStyle(selectedCategory === c.name)}
                onClick={() => { onCategory(c.name); onSub(null); }}
              >
                {c.name}
              </button>
            ))}
          </div>
        </div>

        {/* Subcategory — dependent on selected category */}
        {subOptions.length > 0 && (
          <div style={{ marginBottom: 22 }}>
            <span style={label}>Subcategory</span>
            <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
              <button style={chipStyle(!selectedSub)} onClick={() => onSub(null)}>
                Any
              </button>
              {subOptions.map((sub) => (
                <button key={sub} style={chipStyle(selectedSub === sub)} onClick={() => onSub(sub)}>
                  {sub}
                </button>
              ))}
            </div>
          </div>
        )}

        {/* Price range */}
        <div style={{ marginBottom: 22 }}>
          <span style={label}>Price Range (Rs.)</span>
          <div style={{ display: "flex", gap: 10 }}>
            <input
              style={inputStyle}
              type="number"
              min={0}
              placeholder="Minimum"
              value={minPrice}
              onChange={(e) => onMinPrice(e.target.value)}
            />
            <input
              style={inputStyle}
              type="number"
              min={0}
              placeholder="Maximum"
              value={maxPrice}
              onChange={(e) => onMaxPrice(e.target.value)}
            />
          </div>
        </div>

        {/* Condition */}
        <div style={{ marginBottom: 22 }}>
          <span style={label}>Condition</span>
          <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
            <button style={chipStyle(!condition)} onClick={() => onCondition(null)}>Any</button>
            {["New", "Like New", "Used"].map((c) => (
              <button key={c} style={chipStyle(condition === c)} onClick={() => onCondition(c)}>
                {c}
              </button>
            ))}
          </div>
        </div>

        {/* Location */}
        <div style={{ marginBottom: 22 }}>
          <span style={label}>Location</span>
          <select
            value={location}
            onChange={(e) => onLocation(e.target.value)}
            style={{ ...inputStyle, cursor: "pointer" }}
          >
            {["Islamabad", "Rawalpindi", "Lahore", "Karachi", "Faisalabad", "All"].map((l) => (
              <option key={l} value={l}>{l}</option>
            ))}
          </select>
        </div>

        {/* Product type */}
        <div style={{ marginBottom: 22 }}>
          <span style={label}>Product Type</span>
          <div style={{ display: "flex", gap: 8 }}>
            {[
              { v: "all", l: "All" },
              { v: "buy", l: "Buy Now" },
              { v: "auction", l: "Auction" },
            ].map((o) => (
              <button
                key={o.v}
                style={chipStyle(productType === o.v)}
                onClick={() => onProductType(o.v as any)}
              >
                {o.l}
              </button>
            ))}
          </div>
        </div>

        {/* Sort */}
        <div style={{ marginBottom: 8 }}>
          <span style={label}>Sort By</span>
          <select
            value={sortBy}
            onChange={(e) => onSortBy(e.target.value)}
            style={{ ...inputStyle, cursor: "pointer" }}
          >
            <option value="newest">Newest</option>
            <option value="price_asc">Price: Low to High</option>
            <option value="price_desc">Price: High to Low</option>
            <option value="views">Most Viewed</option>
            <option value="trending">Trending</option>
          </select>
        </div>

        {/* Actions */}
        <div
          style={{
            position: "sticky",
            bottom: -100,
            marginTop: 24,
            display: "flex",
            gap: 10,
            background: C.bg2,
            paddingTop: 12,
          }}
        >
          <button
            onClick={onReset}
            style={{
              flex: 1,
              padding: 12,
              borderRadius: 10,
              border: `1px solid ${C.border}`,
              background: "rgba(15,23,42,0.55)",
              color: C.muted,
              fontWeight: 600,
              fontSize: 13.5,
              cursor: "pointer",
            }}
          >
            Reset
          </button>
          <button
            onClick={onApply}
            style={{
              flex: 2,
              padding: 12,
              borderRadius: 10,
              border: "none",
              background: "linear-gradient(135deg, #1D4ED8, #3B82F6)",
              color: C.white,
              fontWeight: 700,
              fontSize: 13.5,
              cursor: "pointer",
            }}
          >
            Apply Filters
          </button>
        </div>
      </div>
    </div>
  );
}

/* ---------- Main Component ---------- */
export default function SelbuyMarketplace() {
  useFonts();
  const [scrolled, setScrolled] = useState(false);
  const [mobile, setMobile] = useState(false);
  const [searchFocus, setSearchFocus] = useState(false);
  const [query, setQuery] = useState("");

  const [location, setLocation] = useState("Islamabad");
  const [selectedCategory, setSelectedCategory] = useState<string | null>(null);
  const [selectedSub, setSelectedSub] = useState<string | null>(null);
  const [catMenuOpen, setCatMenuOpen] = useState(false);
  const [hoverCat, setHoverCat] = useState<string | null>(null);
  const [visibleCount, setVisibleCount] = useState(12);
  const [detailProduct, setDetailProduct] = useState<ApiProduct | null>(null);

  const [products, setProducts] = useState<ApiProduct[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Filters panel (Section 17)
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [condition, setCondition] = useState<string | null>(null);
  const [minPrice, setMinPrice] = useState("");
  const [maxPrice, setMaxPrice] = useState("");
  const [productType, setProductType] = useState<"all" | "buy" | "auction">("all");
  const [sortBy, setSortBy] = useState("newest");

  // Very light client-side signal for whether we have anything to personalize on yet.
  // A real implementation would read this from a user activity / recommendation service.
  const [hasActivitySignal] = useState(false);
  const isLoggedIn = false; // wire up to real auth state

  /** Redirect to dedicated auth pages — no modal forms */
  const requireAuth = useCallback((_action?: string, mode: "signin" | "signup" = "signin") => {
    appNavigate(mode === "signup" ? "/signup" : "/signin");
  }, []);

  const fetchProducts = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams();
      params.set("limit", "120");
      if (selectedCategory) params.set("category", selectedCategory);
      if (selectedSub) params.set("subcategory", selectedSub);
      if (location && location !== "All") params.set("location", location);
      if (query.trim()) params.set("search", query.trim());
      if (condition) params.set("condition", condition);
      if (minPrice) params.set("minPrice", minPrice);
      if (maxPrice) params.set("maxPrice", maxPrice);
      if (sortBy) params.set("sort", sortBy);

      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 8000);

      const res = await fetch(`${API_BASE}/products?${params.toString()}`, {
        signal: controller.signal,
        headers: { Accept: "application/json" },
      });
      clearTimeout(timeout);

      if (!res.ok) throw new Error(`API ${res.status}`);
      const json = await res.json();
      if (json.success && Array.isArray(json.data)) {
        setProducts(json.data);
      } else if (Array.isArray(json)) {
        setProducts(json);
      } else if (json.data && Array.isArray(json.data)) {
        setProducts(json.data);
      } else {
        setProducts([]);
      }
    } catch (err: any) {
      console.error("Fetch products failed:", err);
      const msg =
        err?.name === "AbortError"
          ? "Server response timed out. Is the backend running?"
          : "Products could not be loaded. Please check the backend (localhost:5000) or API URL.";
      setError(msg);
      setProducts([]);
    } finally {
      setLoading(false);
    }
  }, [selectedCategory, selectedSub, location, query, condition, minPrice, maxPrice, sortBy]);

  useEffect(() => {
    fetchProducts();
  }, [fetchProducts]);

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 40);
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  // Close category menu on outside click
  useEffect(() => {
    if (!catMenuOpen) return;
    const handler = () => setCatMenuOpen(false);
    const t = setTimeout(() => document.addEventListener("click", handler), 0);
    return () => {
      clearTimeout(t);
      document.removeEventListener("click", handler);
    };
  }, [catMenuOpen]);

  const fixedProducts = useMemo(() => products.filter((p) => !p.is_auction), [products]);
  const auctionProducts = useMemo(() => products.filter((p) => p.is_auction), [products]);
  const featured = useMemo(() => fixedProducts.slice(0, 12), [fixedProducts]);
  const trending = useMemo(
    () => [...fixedProducts].sort((a, b) => (b.views || 0) - (a.views || 0)).slice(0, 12),
    [fixedProducts]
  );
  const nearYou = useMemo(
    () =>
      fixedProducts
        .filter((p) => !p.location || p.location === location || p.location === "Rawalpindi")
        .slice(0, 8),
    [fixedProducts, location]
  );
  const flashDeals = useMemo(
    () => fixedProducts.filter((p) => p.old_price && p.old_price > p.price).slice(0, 10),
    [fixedProducts]
  );
  const allProductsFiltered = useMemo(() => {
    if (productType === "buy") return fixedProducts;
    if (productType === "auction") return auctionProducts;
    return products;
  }, [products, fixedProducts, auctionProducts, productType]);

  const activeFilterCount = [
    !!condition,
    !!minPrice,
    !!maxPrice,
    productType !== "all",
    sortBy !== "newest",
  ].filter(Boolean).length;

  const clearAllFilters = () => {
    setCondition(null);
    setMinPrice("");
    setMaxPrice("");
    setProductType("all");
    setSortBy("newest");
    setSelectedCategory(null);
    setSelectedSub(null);
  };

  const handleCategoryClick = (name: string) => {
    setSelectedCategory(name);
    setSelectedSub(null);
    setCatMenuOpen(false);
    setVisibleCount(12);
    document.getElementById("all-products")?.scrollIntoView({ behavior: "smooth" });
  };

  const handleSubClick = (main: string, sub: string) => {
    setSelectedCategory(main);
    setSelectedSub(sub);
    setCatMenuOpen(false);
    setVisibleCount(12);
    document.getElementById("all-products")?.scrollIntoView({ behavior: "smooth" });
  };

  const clearCategory = () => {
    setSelectedCategory(null);
    setSelectedSub(null);
  };

  const suggestions = [
    "iPhone 15 Pro",
    "Gaming Laptop",
    "PS5",
    "Honda Civic",
    "Nike Shoes",
    "Sony Headphones",
  ];

  return (
    <div
      style={{
        background: C.bg,
        color: C.text,
        fontFamily: "'Inter', sans-serif",
        minHeight: "100vh",
        overflowX: "hidden",
      }}
    >
      <style>{`
        @keyframes pulse {
          0% { box-shadow: 0 0 0 0 rgba(255,255,255,0.5); }
          70% { box-shadow: 0 0 0 9px rgba(255,255,255,0); }
          100% { box-shadow: 0 0 0 0 rgba(255,255,255,0); }
        }
        @keyframes spin {
          to { transform: rotate(360deg); }
        }
        @keyframes ticker {
          from { transform: translateX(0); }
          to { transform: translateX(-50%); }
        }
        * { box-sizing: border-box; }
        a { text-decoration: none; color: inherit; }
        img { display: block; max-width: 100%; }
        input, select { font-family: inherit; }
        ::selection { background: rgba(59,130,246,0.35); }
        video { object-fit: cover; }
        .hide-scroll::-webkit-scrollbar { display: none; }
        .hide-scroll { -ms-overflow-style: none; scrollbar-width: none; }
        button:focus-visible, a:focus-visible, input:focus-visible, select:focus-visible {
          outline: 2px solid ${C.cyan};
          outline-offset: 2px;
        }
        input:-webkit-autofill,
        input:-webkit-autofill:hover,
        input:-webkit-autofill:focus,
        input:-webkit-autofill:active {
          -webkit-box-shadow: 0 0 0 1000px rgba(15,23,42,0.95) inset !important;
          -webkit-text-fill-color: #F8FAFC !important;
          caret-color: #F8FAFC !important;
          transition: background-color 5000s ease-in-out 0s;
        }
      `}</style>

      <ProductDetail
        product={detailProduct}
        onClose={() => setDetailProduct(null)}
        onBuy={() => requireAuth("Buy this product", "signin")}
        onCart={() => requireAuth("Add to cart", "signin")}
        onBid={() => requireAuth("Place a bid", "signin")}
      />

      <FiltersPanel
        open={filtersOpen}
        onClose={() => setFiltersOpen(false)}
        selectedCategory={selectedCategory}
        selectedSub={selectedSub}
        onCategory={setSelectedCategory}
        onSub={setSelectedSub}
        location={location}
        onLocation={setLocation}
        condition={condition}
        onCondition={setCondition}
        minPrice={minPrice}
        onMinPrice={setMinPrice}
        maxPrice={maxPrice}
        onMaxPrice={setMaxPrice}
        productType={productType}
        onProductType={setProductType}
        sortBy={sortBy}
        onSortBy={setSortBy}
        onApply={() => {
          setFiltersOpen(false);
          setVisibleCount(12);
          fetchProducts();
        }}
        onReset={() => {
          clearAllFilters();
          setFiltersOpen(false);
        }}
      />

      {/* ========== NAVBAR ========== */}
      <header
        style={{
          position: "fixed",
          top: 0,
          left: 0,
          right: 0,
          zIndex: 100,
          background: scrolled ? "rgba(5,8,15,0.9)" : "transparent",
          backdropFilter: scrolled ? "blur(18px) saturate(1.25)" : "none",
          borderBottom: scrolled ? `1px solid ${C.border}` : "1px solid transparent",
          transition: "all 0.3s ease",
        }}
      >
        <nav
          style={{
            maxWidth: 1280,
            margin: "0 auto",
            padding: scrolled ? "10px 20px" : "13px 20px",
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            gap: 14,
          }}
        >
          <a href="/" onClick={(e) => { e.preventDefault(); appNavigate("/"); }} style={{ display: "flex", alignItems: "center", gap: 9, flexShrink: 0 }}>
            <div
              style={{
                width: 34,
                height: 34,
                borderRadius: 9,
                background: "linear-gradient(135deg, #3B82F6, #8B5CF6)",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                boxShadow: "0 4px 12px rgba(59,130,246,0.35)",
              }}
            >
              <Zap size={17} color={C.white} />
            </div>
            <span
              style={{
                fontFamily: "'Plus Jakarta Sans', sans-serif",
                fontWeight: 800,
                fontSize: 19,
                color: C.white,
                letterSpacing: "-0.02em",
              }}
            >
              Selbuy
            </span>
          </a>

          {/* Categories dropdown */}
          <div style={{ position: "relative" }} className="nav-cats" onClick={(e) => e.stopPropagation()}>
            <button
              onClick={() => setCatMenuOpen(!catMenuOpen)}
              style={{
                display: "flex",
                alignItems: "center",
                gap: 6,
                background: catMenuOpen ? "rgba(59,130,246,0.15)" : "transparent",
                border: `1px solid ${catMenuOpen ? C.borderH : "transparent"}`,
                color: C.white,
                fontSize: 13.5,
                fontWeight: 600,
                padding: "8px 13px",
                borderRadius: 9,
                cursor: "pointer",
                transition: "all 0.2s",
              }}
            >
              Categories <ChevronDown size={15} style={{ transition: "transform 0.2s", transform: catMenuOpen ? "rotate(180deg)" : "none" }} />
            </button>

            {catMenuOpen && (
              <div
                style={{
                  position: "absolute",
                  top: "100%",
                  left: 0,
                  marginTop: 8,
                  display: "flex",
                  background: C.bg2,
                  border: `1px solid ${C.border}`,
                  borderRadius: 14,
                  boxShadow: "0 24px 48px rgba(0,0,0,0.55)",
                  overflow: "hidden",
                  zIndex: 50,
                  minWidth: 540,
                }}
                onMouseLeave={() => setHoverCat(null)}
              >
                <div style={{ width: 210, borderRight: `1px solid ${C.border}`, padding: "10px 0" }}>
                  {CATEGORY_TREE.map((c) => (
                    <div
                      key={c.name}
                      onMouseEnter={() => setHoverCat(c.name)}
                      onClick={() => handleCategoryClick(c.name)}
                      style={{
                        padding: "11px 16px",
                        fontSize: 13.5,
                        color: hoverCat === c.name || selectedCategory === c.name ? C.cyan : C.muted,
                        background: hoverCat === c.name ? "rgba(59,130,246,0.1)" : "transparent",
                        cursor: "pointer",
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "space-between",
                        fontWeight: hoverCat === c.name ? 600 : 500,
                        transition: "all 0.15s",
                      }}
                    >
                      <span style={{ display: "flex", alignItems: "center", gap: 9 }}>
                        <CatIcon name={c.icon} size={16} /> {c.name}
                      </span>
                      <ChevronRight size={14} />
                    </div>
                  ))}
                </div>
                <div style={{ flex: 1, padding: "12px 16px", minHeight: 300 }}>
                  {(hoverCat ? CATEGORY_TREE.find((c) => c.name === hoverCat) : CATEGORY_TREE[0])?.subs.map(
                    (sub) => (
                      <div
                        key={sub}
                        onClick={() => handleSubClick(hoverCat || CATEGORY_TREE[0].name, sub)}
                        style={{
                          padding: "9px 12px",
                          fontSize: 13.5,
                          color: C.muted,
                          cursor: "pointer",
                          borderRadius: 8,
                          transition: "background 0.15s",
                        }}
                        onMouseEnter={(e) => (e.currentTarget.style.background = "rgba(59,130,246,0.08)")}
                        onMouseLeave={(e) => (e.currentTarget.style.background = "transparent")}
                      >
                        {sub}
                      </div>
                    )
                  )}
                </div>
              </div>
            )}
          </div>

          <div className="nav-links" style={{ display: "flex", gap: 20, alignItems: "center" }}>
            {["Products", "Live Auctions", "Near You"].map((l) => (
              <a
                key={l}
                href={`#${l.toLowerCase().replace(" ", "")}`}
                style={{ fontSize: 13.5, fontWeight: 500, color: C.muted, transition: "color 0.2s" }}
                onMouseEnter={(e) => (e.currentTarget.style.color = C.white)}
                onMouseLeave={(e) => (e.currentTarget.style.color = C.muted)}
              >
                {l}
              </a>
            ))}
          </div>

          <div style={{ display: "flex", alignItems: "center", gap: 4 }}>
            <button
              style={{ background: "none", border: "none", color: C.muted, cursor: "pointer", padding: 8 }}
              onClick={() => requireAuth("Wishlist / Save products")}
              aria-label="Wishlist"
            >
              <Heart size={18} />
            </button>
            <button
              style={{ background: "none", border: "none", color: C.muted, cursor: "pointer", padding: 8 }}
              onClick={() => requireAuth("Notifications")}
              aria-label="Notifications"
            >
              <Bell size={18} />
            </button>
            <button
              onClick={() => { appNavigate("/signin"); }}
              style={{
                background: "none",
                border: "none",
                color: C.muted,
                fontSize: 13.5,
                fontWeight: 500,
                cursor: "pointer",
                display: "flex",
                alignItems: "center",
                gap: 5,
                padding: "6px 10px",
              }}
            >
              <LogIn size={15} /> Login
            </button>
            <Btn solid size="sm" onClick={() => { appNavigate("/signup"); }}>
              <UserPlus size={14} /> Sign up
            </Btn>
            <button
              onClick={() => { appNavigate("/signup"); }}
              style={{
                display: "flex",
                alignItems: "center",
                gap: 6,
                background: "rgba(59,130,246,0.12)",
                border: `1px solid ${C.borderH}`,
                color: C.cyan,
                fontSize: 13,
                fontWeight: 600,
                padding: "8px 12px",
                borderRadius: 9,
                cursor: "pointer",
                marginLeft: 4,
              }}
              className="sell-btn"
            >
              <Tag size={13} /> Sell
            </button>
            <button
              className="menu-btn"
              onClick={() => setMobile(!mobile)}
              aria-label="Menu"
              style={{
                display: "none",
                background: "none",
                border: "none",
                color: C.white,
                cursor: "pointer",
                padding: 6,
              }}
            >
              {mobile ? <X size={22} /> : <Menu size={22} />}
            </button>
          </div>
        </nav>

        {mobile && (
          <div style={{ background: C.bg2, borderTop: `1px solid ${C.border}`, padding: "14px 20px 20px" }}>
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
                </span>
              </button>
            ))}
            <div style={{ display: "flex", gap: 10, marginTop: 14 }}>
              <Btn onClick={() => { appNavigate("/signin"); }} style={{ flex: 1, justifyContent: "center" }}>
                Login
              </Btn>
              <Btn solid onClick={() => { appNavigate("/signup"); }} style={{ flex: 1, justifyContent: "center" }}>
                Sign up
              </Btn>
            </div>
          </div>
        )}
      </header>

      {/* ========== HERO (ELEXOFT-style structure) ========== */}
      <section
        style={{
          position: "relative",
          minHeight: "100vh",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          overflow: "hidden",
        }}
      >
        <video
          autoPlay
          muted
          loop
          playsInline
          poster={FALLBACK_IMG}
          style={{
            position: "absolute",
            top: 0,
            left: 0,
            width: "100%",
            height: "100%",
            objectFit: "cover",
            objectPosition: "center center",
            zIndex: 0,
          }}
        >
          <source src={VIDEO_HERO} type="video/mp4" />
        </video>

        {/* Dark overlay — matches professional software-house look */}
        <div
          style={{
            position: "absolute",
            inset: 0,
            background:
              "linear-gradient(180deg, rgba(5,8,15,0.62) 0%, rgba(5,8,15,0.72) 40%, rgba(5,8,15,0.88) 100%)",
            zIndex: 1,
          }}
        />
        <div
          style={{
            position: "absolute",
            inset: 0,
            background: "radial-gradient(ellipse at 50% 35%, rgba(59,130,246,0.12) 0%, transparent 60%)",
            zIndex: 1,
          }}
        />

        {/* Centered content — properly spaced so it is NOT too high */}
        <div
          style={{
            position: "relative",
            zIndex: 3,
            maxWidth: 920,
            margin: "0 auto",
            padding: "140px 24px 80px",
            textAlign: "center",
            width: "100%",
            display: "flex",
            flexDirection: "column",
            alignItems: "center",
          }}
        >
          {/* Small uppercase eyebrow — states what Selbuy actually is */}
          <p
            style={{
              fontSize: 12.5,
              fontWeight: 650,
              letterSpacing: "0.18em",
              textTransform: "uppercase",
              color: C.cyan,
              margin: "0 0 16px",
            }}
          >
            Pakistan's Marketplace
          </p>

          {/* Main headline — marketplace-focused, not agency copy */}
          <h1
            style={{
              fontFamily: "'Plus Jakarta Sans', sans-serif",
              fontWeight: 800,
              fontSize: "clamp(28px, 5vw, 46px)",
              lineHeight: 1.15,
              letterSpacing: "-0.03em",
              margin: "0 0 18px",
              color: C.white,
              maxWidth: 820,
            }}
          >
            Buy. Sell. Discover What's Next.
          </h1>

          {/* Subtitle */}
          <p
            style={{
              fontSize: 16.5,
              color: "rgba(226, 232, 240, 0.85)",
              margin: "0 0 32px",
              maxWidth: 560,
              lineHeight: 1.6,
            }}
          >
            Discover products from trusted sellers, explore live auctions, and find what you need with a smarter marketplace experience.
          </p>

          {/* Search bar — this is the primary action on the page */}
          <div
            style={{
              position: "relative",
              background: "rgba(15,23,42,0.78)",
              border: `1px solid ${searchFocus ? C.borderH : "rgba(148,163,184,0.18)"}`,
              borderRadius: 14,
              padding: "5px 5px 5px 16px",
              display: "flex",
              alignItems: "center",
              gap: 10,
              boxShadow: searchFocus
                ? "0 0 0 3px rgba(59,130,246,0.15), 0 12px 32px rgba(0,0,0,0.4)"
                : "0 10px 28px rgba(0,0,0,0.35)",
              maxWidth: 560,
              width: "100%",
              backdropFilter: "blur(14px)",
              transition: "border-color 0.2s, box-shadow 0.2s",
            }}
          >
            <Search size={18} color={C.dim} />
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              onFocus={() => setSearchFocus(true)}
              onBlur={() => setTimeout(() => setSearchFocus(false), 180)}
              onKeyDown={(e) => e.key === "Enter" && fetchProducts()}
              placeholder="Search products, categories, brands..."
              style={{
                flex: 1,
                background: "transparent",
                border: "none",
                outline: "none",
                color: C.white,
                fontSize: 15,
                padding: "12px 0",
              }}
            />
            <button
              style={{ background: "none", border: "none", color: C.dim, cursor: "pointer", padding: 6 }}
              aria-label="Voice search"
            >
              <Mic size={16} />
            </button>
            <button
              onClick={() => fetchProducts()}
              style={{
                background: "linear-gradient(135deg, #1D4ED8, #3B82F6)",
                border: "none",
                color: C.white,
                borderRadius: 10,
                padding: "10px 16px",
                fontWeight: 650,
                fontSize: 13.5,
                cursor: "pointer",
              }}
            >
              Search
            </button>
          </div>

          {searchFocus && (
            <div
              style={{
                marginTop: 8,
                background: C.bg2,
                border: `1px solid ${C.border}`,
                borderRadius: 12,
                padding: "6px 0",
                maxWidth: 560,
                width: "100%",
                textAlign: "left",
                boxShadow: "0 16px 32px rgba(0,0,0,0.4)",
              }}
            >
              {suggestions
                .filter((s) => !query || s.toLowerCase().includes(query.toLowerCase()))
                .map((s) => (
                  <div
                    key={s}
                    style={{
                      padding: "10px 16px",
                      fontSize: 14,
                      color: C.muted,
                      cursor: "pointer",
                      display: "flex",
                      alignItems: "center",
                      gap: 10,
                      transition: "background 0.15s",
                    }}
                    onMouseDown={() => {
                      setQuery(s);
                      setTimeout(fetchProducts, 40);
                    }}
                    onMouseEnter={(e) => (e.currentTarget.style.background = "rgba(59,130,246,0.08)")}
                    onMouseLeave={(e) => (e.currentTarget.style.background = "transparent")}
                  >
                    <TrendingUp size={14} color={C.cyan} /> {s}
                  </div>
                ))}
            </div>
          )}

          {/* Location selector */}
          <div style={{ display: "flex", flexWrap: "wrap", gap: 8, marginTop: 18, justifyContent: "center" }}>
            <div
              style={{
                display: "flex",
                alignItems: "center",
                gap: 6,
                background: "rgba(15,23,42,0.65)",
                border: `1px solid ${C.border}`,
                borderRadius: 9,
                padding: "7px 12px",
                fontSize: 13,
                color: C.muted,
              }}
            >
              <MapPin size={13} color={C.cyan} />
              <select
                value={location}
                onChange={(e) => setLocation(e.target.value)}
                style={{
                  background: "transparent",
                  border: "none",
                  color: C.white,
                  fontSize: 13,
                  outline: "none",
                  cursor: "pointer",
                }}
              >
                {["Islamabad", "Rawalpindi", "Lahore", "Karachi", "Faisalabad", "All"].map((l) => (
                  <option key={l} value={l}>
                    {l}
                  </option>
                ))}
              </select>
            </div>
          </div>
        </div>
      </section>

      {/* Trust bar — real, minimal marketplace information (no fabricated activity feed) */}
      <div
        style={{
          background: C.bg2,
          borderBottom: `1px solid ${C.border}`,
          padding: "14px 0",
        }}
      >
        <div
          style={{
            maxWidth: 1280,
            margin: "0 auto",
            padding: "0 20px",
            display: "flex",
            flexWrap: "wrap",
            justifyContent: "center",
            gap: "10px 32px",
          }}
        >
          {[
            { icon: ShieldCheck, label: "Secure buying experience" },
            { icon: Gavel, label: "Live auctions available" },
            { icon: MapPin, label: "Discover products near you" },
          ].map(({ icon: Icon, label }) => (
            <span
              key={label}
              style={{
                display: "flex",
                alignItems: "center",
                gap: 8,
                fontSize: 13,
                color: C.muted,
                whiteSpace: "nowrap",
              }}
            >
              <Icon size={14} color={C.cyan} />
              {label}
            </span>
          ))}
        </div>
      </div>

      {/* ========== CATEGORIES ========== */}
<section
  id="categories"
  style={{
    padding: "56px 0 44px",
    position: "relative",
    background: C.bg,
  }}
>
  <div
    style={{
      maxWidth: 1280,
      margin: "0 auto",
      padding: "0 20px",
      position: "relative",
    }}
  >
    <Reveal>
      <div
        style={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
          marginBottom: 20,
        }}
      >
        <h2
          style={{
            fontFamily: "'Plus Jakarta Sans', sans-serif",
            fontWeight: 750,
            fontSize: "clamp(20px,2.6vw,24px)",
            margin: 0,
            color: C.white,
          }}
        >
          Categories
        </h2>

        {selectedCategory && (
          <button
            onClick={clearCategory}
            style={{
              background: "none",
              border: "none",
              color: C.cyan,
              fontSize: 13.5,
              cursor: "pointer",
              fontWeight: 600,
            }}
          >
            Clear filter ×
          </button>
        )}
      </div>
    </Reveal>

    <div
      style={{
        display: "grid",
        gridTemplateColumns: "repeat(auto-fill, minmax(108px, 1fr))",
        gap: 12,
      }}
    >
      {CATEGORY_TREE.map((c, i) => (
        <Reveal key={c.name} delay={i * 0.02}>
          <button
            onClick={() => handleCategoryClick(c.name)}
            style={{
              display: "flex",
              flexDirection: "column",
              alignItems: "center",
              gap: 11,
              padding: "20px 8px 18px",

              background:
                selectedCategory === c.name
                  ? "rgba(59,130,246,0.18)"
                  : "rgba(15,23,42,0.72)",

              border: `1px solid ${
                selectedCategory === c.name
                  ? C.borderH
                  : C.border
              }`,

              borderRadius: 14,
              cursor: "pointer",
              width: "100%",
              transition: "all 0.22s",

              backdropFilter: "blur(8px)",
              WebkitBackdropFilter: "blur(8px)",
            }}
            onMouseEnter={(e) => {
              if (selectedCategory !== c.name) {
                e.currentTarget.style.borderColor = C.borderH;
                e.currentTarget.style.transform = "translateY(-3px)";
              }
            }}
            onMouseLeave={(e) => {
              if (selectedCategory !== c.name) {
                e.currentTarget.style.borderColor = C.border;
                e.currentTarget.style.transform = "none";
              }
            }}
          >
            <div
              style={{
                width: 50,
                height: 50,
                borderRadius: 13,
                background:
                  selectedCategory === c.name
                    ? "rgba(34,211,238,0.15)"
                    : "rgba(59,130,246,0.1)",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
              }}
            >
              <CatIcon name={c.icon} size={22} />
            </div>

            <span
              style={{
                fontSize: 12.5,
                fontWeight: 600,
                color: C.white,
                textAlign: "center",
                lineHeight: 1.3,
              }}
            >
              {c.name}
            </span>
          </button>
        </Reveal>
      ))}
    </div>

    {selectedCategory && (
      <div
        style={{
          marginTop: 16,
          display: "flex",
          flexWrap: "wrap",
          gap: 8,
        }}
      >
        {CATEGORY_TREE.find(
          (c) => c.name === selectedCategory
        )?.subs.map((sub) => (
          <button
            key={sub}
            onClick={() =>
              handleSubClick(selectedCategory, sub)
            }
            style={{
              padding: "7px 14px",
              borderRadius: 18,
              border: `1px solid ${
                selectedSub === sub
                  ? C.borderH
                  : C.border
              }`,
              background:
                selectedSub === sub
                  ? "rgba(59,130,246,0.14)"
                  : "rgba(5,11,20,0.55)",
              color:
                selectedSub === sub
                  ? C.cyan
                  : C.muted,
              fontSize: 13,
              cursor: "pointer",
              transition: "all 0.15s",
            }}
          >
            {sub}
          </button>
        ))}
      </div>
    )}
  </div>
</section>

      
      {/* ========== FLASH DEALS ========== */}
{!loading && flashDeals.length > 0 && (
  <section
    style={{
      padding: "48px 0",
      position: "relative",
      background: C.bg2,
    }}
  >
    <div
      style={{
        maxWidth: 1280,
        margin: "0 auto",
        padding: "0 20px",
        position: "relative",
      }}
    >
      <Reveal>
        <h2
          style={{
            fontFamily: "'Plus Jakarta Sans', sans-serif",
            fontWeight: 750,
            fontSize: 22,
            margin: "0 0 18px",
            color: C.white,
            display: "flex",
            alignItems: "center",
            gap: 9,
          }}
        >
          <Flame size={19} color={C.orange} />
          Flash Deals
        </h2>
      </Reveal>

      <div
        className="hide-scroll"
        style={{
          display: "flex",
          gap: 14,
          overflowX: "auto",
          paddingBottom: 8,
        }}
      >
        {flashDeals.map((p) => (
          <div
            key={p.id}
            style={{
              minWidth: 200,
              flexShrink: 0,
            }}
          >
            <ProductCard
              product={p}
              onOpen={() => setDetailProduct(p)}
              onSave={() =>
                requireAuth("Save to wishlist")
              }
              onBuy={() =>
                requireAuth("Buy this product")
              }
            />
          </div>
        ))}
      </div>
    </div>
  </section>
)}

      {/* ========== FEATURED + LIVE AUCTIONS ========== */}
{(!loading && (featured.length > 0 || auctionProducts.length > 0)) && (
  <>
    {/* ========== FEATURED ========== */}
    {featured.length > 0 && (
      <section
        id="products"
        style={{
          padding: "50px 0 40px",
          position: "relative",
          background: C.bg,
        }}
      >
        <div style={{ maxWidth: 1280, margin: "0 auto", padding: "0 20px" }}>
          <Reveal>
            <h2
              style={{
                fontFamily: "'Plus Jakarta Sans', sans-serif",
                fontWeight: 750,
                fontSize: 22,
                margin: "0 0 18px",
                color: C.white,
              }}
            >
              Featured Products
            </h2>
          </Reveal>
          <div
            className="product-grid"
            style={{ display: "grid", gridTemplateColumns: "repeat(4, 1fr)", gap: 16 }}
          >
            {featured.map((p, i) => (
              <Reveal key={p.id} delay={i * 0.025}>
                <ProductCard
                  product={p}
                  onOpen={() => setDetailProduct(p)}
                  onSave={() => requireAuth("Save to wishlist")}
                  onBuy={() => requireAuth("Buy this product")}
                  onBid={() => requireAuth("Place a bid")}
                />
              </Reveal>
            ))}
          </div>
        </div>
      </section>
    )}

    {/* ========== LIVE AUCTIONS ========== */}
    {auctionProducts.length > 0 && (
      <section
        id="liveauctions"
        style={{
          padding: "40px 0 52px",
          position: "relative",
          background: C.bg,
        }}
      >
        <div style={{ maxWidth: 1280, margin: "0 auto", padding: "0 20px" }}>
          <Reveal>
            <h2
              style={{
                fontFamily: "'Plus Jakarta Sans', sans-serif",
                fontWeight: 750,
                fontSize: 22,
                margin: "0 0 18px",
                color: C.white,
                display: "flex",
                alignItems: "center",
                gap: 9,
              }}
            >
              <span
                style={{
                  width: 8,
                  height: 8,
                  borderRadius: "50%",
                  background: C.red,
                  animation: "pulse 1.3s infinite",
                }}
              />
              Live Auctions
            </h2>
          </Reveal>
          <div
            className="product-grid"
            style={{ display: "grid", gridTemplateColumns: "repeat(4, 1fr)", gap: 16 }}
          >
            {auctionProducts.slice(0, 8).map((p, i) => (
              <Reveal key={p.id} delay={i * 0.03}>
                <ProductCard
                  product={p}
                  onOpen={() => setDetailProduct(p)}
                  onSave={() => requireAuth("Save to wishlist")}
                  onBuy={() => requireAuth("Buy this product")}
                  onBid={() => requireAuth("Place a bid on this auction")}
                />
              </Reveal>
            ))}
          </div>
        </div>
      </section>
    )}
  </>
)}

     {/* ========== TRENDING + NEAR YOU ========== */}
{(!loading && (trending.length > 0 || nearYou.length > 0)) && (
  <>
    {/* ========== TRENDING ========== */}
    {trending.length > 0 && (
      <section
        style={{
          padding: "48px 0 40px",
          position: "relative",
          background: C.bg2,
        }}
      >
        <div style={{ maxWidth: 1280, margin: "0 auto", padding: "0 20px" }}>
          <Reveal>
            <h2
              style={{
                fontFamily: "'Plus Jakarta Sans', sans-serif",
                fontWeight: 750,
                fontSize: 22,
                margin: "0 0 18px",
                color: C.white,
              }}
            >
              Trending
            </h2>
          </Reveal>
          <div
            className="product-grid"
            style={{ display: "grid", gridTemplateColumns: "repeat(4, 1fr)", gap: 16 }}
          >
            {trending.map((p, i) => (
              <Reveal key={"tr-" + p.id} delay={i * 0.025}>
                <ProductCard
                  product={p}
                  onOpen={() => setDetailProduct(p)}
                  onSave={() => requireAuth("Save to wishlist")}
                  onBuy={() => requireAuth("Buy this product")}
                />
              </Reveal>
            ))}
          </div>
        </div>
      </section>
    )}

    {/* ========== NEAR YOU ========== */}
    {nearYou.length > 0 && (
      <section
        id="nearyou"
        style={{
          padding: "40px 0 48px",
          position: "relative",
          background: C.bg2,
        }}
      >
        <div style={{ maxWidth: 1280, margin: "0 auto", padding: "0 20px" }}>
          <Reveal>
            <h2
              style={{
                fontFamily: "'Plus Jakarta Sans', sans-serif",
                fontWeight: 750,
                fontSize: 22,
                margin: "0 0 18px",
                color: C.white,
                display: "flex",
                alignItems: "center",
                gap: 9,
              }}
            >
              <Navigation size={19} color={C.cyan} /> Near You — {location}
            </h2>
          </Reveal>
          <div
            className="product-grid"
            style={{ display: "grid", gridTemplateColumns: "repeat(4, 1fr)", gap: 16 }}
          >
            {nearYou.map((p, i) => (
              <Reveal key={"near-" + p.id} delay={i * 0.025}>
                <ProductCard
                  product={p}
                  onOpen={() => setDetailProduct(p)}
                  onSave={() => requireAuth("Save to wishlist")}
                  onBuy={() => requireAuth("Buy this product")}
                />
              </Reveal>
            ))}
          </div>
        </div>
      </section>
    )}
  </>
)}

    {/* ========== RECOMMENDED FOR YOU (AI) ========== */}
    {!loading && (
      <section
        style={{
          padding: "40px 0 48px",
          position: "relative",
          background: C.bg,
        }}
      >
        <div style={{ maxWidth: 1280, margin: "0 auto", padding: "0 20px" }}>
          <Reveal>
            <h2
              style={{
                fontFamily: "'Plus Jakarta Sans', sans-serif",
                fontWeight: 750,
                fontSize: 22,
                margin: "0 0 4px",
                color: C.white,
                display: "flex",
                alignItems: "center",
                gap: 9,
              }}
            >
              <Sparkles size={18} color={C.purple} />
              Recommended for You
            </h2>
            <p style={{ margin: "0 0 18px", fontSize: 13.5, color: C.dim }}>
              Based on what you're exploring on Selbuy.
            </p>
          </Reveal>

          {isLoggedIn && hasActivitySignal && trending.length > 0 ? (
            <div
              className="product-grid"
              style={{ display: "grid", gridTemplateColumns: "repeat(4, 1fr)", gap: 16 }}
            >
              {trending.slice(0, 8).map((p, i) => (
                <Reveal key={"rec-" + p.id} delay={i * 0.025}>
                  <ProductCard
                    product={p}
                    onOpen={() => setDetailProduct(p)}
                    onSave={() => requireAuth("Save to wishlist")}
                    onBuy={() => requireAuth("Buy this product")}
                  />
                </Reveal>
              ))}
            </div>
          ) : (
            <div
              style={{
                padding: "28px 24px",
                background: "rgba(15,23,42,0.55)",
                border: `1px solid ${C.border}`,
                borderRadius: 14,
                fontSize: 14,
                color: C.muted,
              }}
            >
              {isLoggedIn
                ? "Explore more products to improve your recommendations."
                : "Sign in to get product recommendations personalized to your activity."}
            </div>
          )}
        </div>
      </section>
    )}

    {/* ========== ALL PRODUCTS ========== */}
<section
  id="all-products"
  style={{
    padding: "48px 0 60px",
    position: "relative",
    background: C.bg,
    minHeight: "60vh",
  }}
>
  <div
    style={{
      maxWidth: 1280,
      margin: "0 auto",
      padding: "0 20px",
      position: "relative",
    }}
  >
    {/* ========== HEADER ========== */}
    <Reveal>
      <div
        style={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
          marginBottom: 18,
          flexWrap: "wrap",
          gap: 12,
        }}
      >
        <div>
          <h2
            style={{
              fontFamily: "'Plus Jakarta Sans', sans-serif",
              fontWeight: 750,
              fontSize: 22,
              margin: 0,
              color: C.white,
            }}
          >
            {selectedCategory ? selectedCategory : "All Products"}

            {selectedSub ? ` · ${selectedSub}` : ""}

            <span
              style={{
                fontSize: 14.5,
                fontWeight: 500,
                color: C.dim,
                marginLeft: 10,
              }}
            >
              ({allProductsFiltered.length})
            </span>
          </h2>

          <p
            style={{
              margin: "6px 0 0",
              fontSize: 13,
              color: C.dim,
            }}
          >
            Discover amazing products from trusted sellers
          </p>
        </div>

        {/* FILTER BUTTON */}
        <button
          onClick={() => setFiltersOpen(true)}
          style={{
            display: "flex",
            alignItems: "center",
            gap: 6,
            padding: "9px 16px",
            borderRadius: 10,
            border: `1px solid ${C.borderH}`,
            background: "rgba(59,130,246,0.12)",
            color: C.cyan,
            fontSize: 13,
            cursor: "pointer",
            fontWeight: 600,
            backdropFilter: "blur(10px)",
            WebkitBackdropFilter: "blur(10px)",
            transition: "all 0.25s ease",
          }}
        >
          <SlidersHorizontal size={15} />
          Filters
          {activeFilterCount > 0 && (
            <span
              style={{
                background: C.cyan,
                color: "#05080F",
                borderRadius: 999,
                fontSize: 11,
                fontWeight: 800,
                minWidth: 18,
                height: 18,
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                padding: "0 5px",
              }}
            >
              {activeFilterCount}
            </span>
          )}
        </button>
      </div>
    </Reveal>

    {/* ========== LOADING SKELETONS ========== */}
    {loading && (
      <div
        className="product-grid"
        style={{ display: "grid", gridTemplateColumns: "repeat(4, 1fr)", gap: 16 }}
      >
        {Array.from({ length: 8 }).map((_, i) => (
          <SkeletonCard key={i} />
        ))}
      </div>
    )}

    {/* ========== ERROR STATE ========== */}
    {!loading && error && (
      <div
        style={{
          textAlign: "center",
          padding: "70px 20px",
          background: "rgba(5,11,20,0.55)",
          border: `1px solid ${C.border}`,
          borderRadius: 16,
        }}
      >
        <div
          style={{
            width: 56,
            height: 56,
            borderRadius: "50%",
            background: "rgba(239,68,68,0.12)",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            margin: "0 auto 16px",
          }}
        >
          <X size={26} color={C.red} />
        </div>
        <h3 style={{ margin: "0 0 8px", fontSize: 16, fontWeight: 700, color: C.white }}>
          Unable to load products
        </h3>
        <p style={{ margin: "0 0 20px", fontSize: 13.5, color: C.dim, maxWidth: 360, marginLeft: "auto", marginRight: "auto" }}>
          Something went wrong while connecting to the marketplace.
        </p>
        <button
          onClick={() => fetchProducts()}
          style={{
            display: "inline-flex",
            alignItems: "center",
            gap: 8,
            padding: "10px 20px",
            borderRadius: 10,
            border: "none",
            background: "linear-gradient(135deg, #1D4ED8, #3B82F6)",
            color: C.white,
            fontWeight: 650,
            fontSize: 13.5,
            cursor: "pointer",
          }}
        >
          <RefreshCw size={15} /> Try Again
        </button>
      </div>
    )}

    {/* ========== NO PRODUCTS ========== */}
    {!loading && !error && allProductsFiltered.length === 0 && (
      <div
        style={{
          textAlign: "center",
          padding: "70px 20px",
          color: C.muted,
          background: "rgba(5,11,20,0.55)",
          border: `1px solid ${C.border}`,
          borderRadius: 16,
          backdropFilter: "blur(12px)",
          WebkitBackdropFilter: "blur(12px)",
        }}
      >
        <Package
          size={44}
          style={{
            marginBottom: 14,
            opacity: 0.45,
            color: C.cyan,
          }}
        />

        <h3 style={{ fontSize: 16, fontWeight: 700, color: C.white, margin: "0 0 6px" }}>
          No products found
        </h3>
        <p
          style={{
            fontSize: 14,
            margin: 0,
            color: C.muted,
          }}
        >
          Try changing your search or exploring another category.
        </p>

        <button
          onClick={clearAllFilters}
          style={{
            marginTop: 16,
            color: C.cyan,
            background: "rgba(59,130,246,0.10)",
            border: `1px solid ${C.borderH}`,
            borderRadius: 8,
            padding: "9px 16px",
            cursor: "pointer",
            fontWeight: 600,
            fontSize: 14,
          }}
        >
          Clear Filters
        </button>
      </div>
    )}

    {/* ========== PRODUCTS GRID ========== */}
    {!loading && !error && allProductsFiltered.length > 0 && (
      <div
        className="product-grid"
        style={{
          display: "grid",
          gridTemplateColumns: "repeat(4, 1fr)",
          gap: 16,
        }}
      >
        {allProductsFiltered.slice(0, visibleCount).map((p, i) => (
          <Reveal
            key={"all-" + p.id}
            delay={Math.min(i * 0.015, 0.2)}
          >
            <ProductCard
              product={p}
              onOpen={() => setDetailProduct(p)}
              onSave={() => requireAuth("Save to wishlist")}
              onBuy={() => requireAuth("Buy this product")}
              onBid={() => requireAuth("Place a bid")}
            />
          </Reveal>
        ))}
      </div>
    )}

    {/* ========== LOAD MORE ========== */}
    {!loading && !error &&
      visibleCount < allProductsFiltered.length && (
        <div
          style={{
            textAlign: "center",
            marginTop: 36,
          }}
        >
          <Btn
            onClick={() =>
              setVisibleCount((c) => c + 12)
            }
            size="lg"
          >
            Load more
            <ChevronDown size={16} />
          </Btn>

          <p
            style={{
              fontSize: 12.5,
              color: C.dim,
              marginTop: 12,
              marginBottom: 0,
            }}
          >
            Showing{" "}
            {Math.min(visibleCount, allProductsFiltered.length)}{" "}
            of {allProductsFiltered.length} products
          </p>
        </div>
      )}

    {/* ========== ALL PRODUCTS LOADED ========== */}
    {!loading && !error &&
      allProductsFiltered.length > 0 &&
      visibleCount >= allProductsFiltered.length && (
        <div
          style={{
            textAlign: "center",
            marginTop: 36,
            color: C.dim,
            fontSize: 13,
          }}
        >
          ✓ You've reached the end of all products
        </div>
      )}
  </div>
</section>

      {/* ========== FOOTER ========== */}
      <footer
        style={{
          borderTop: "none",
          background: C.bg2,
          padding: "40px 0 24px",
        }}
      >
        <div style={{ maxWidth: 1280, margin: "0 auto", padding: "0 20px" }}>
          <div
            style={{
              display: "flex",
              justifyContent: "space-between",
              gap: 32,
              flexWrap: "wrap",
              marginBottom: 28,
            }}
          >
            <div style={{ maxWidth: 260 }}>
              <div style={{ display: "flex", alignItems: "center", gap: 9, marginBottom: 10 }}>
                <div
                  style={{
                    width: 26,
                    height: 26,
                    borderRadius: 7,
                    background: "linear-gradient(135deg, #3B82F6, #8B5CF6)",
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                  }}
                >
                  <Zap size={13} color={C.white} />
                </div>
                <span
                  style={{
                    fontFamily: "'Plus Jakarta Sans', sans-serif",
                    fontWeight: 750,
                    fontSize: 16,
                    color: C.white,
                  }}
                >
                  Selbuy
                </span>
              </div>
              <p style={{ fontSize: 13, color: C.dim, lineHeight: 1.55, margin: 0 }}>
                Marketplace for discovery, live auctions and trusted sellers — guest-first experience.
              </p>
            </div>
            <div style={{ display: "flex", gap: 40, flexWrap: "wrap" }}>
              {[
                {
                  t: "Marketplace",
                  links: [
                    { l: "All products", h: "#all-products" },
                    { l: "Live auctions", h: "#liveauctions" },
                    { l: "Categories", h: "#categories" },
                  ],
                },
                {
                  t: "Account",
                  links: [
                    { l: "Signin", h: "/signin" },
                    { l: "Sign up", h: "/signup" },
                    { l: "Sell product", h: "/signup" },
                  ],
                },
                {
                  t: "Trust",
                  links: [
                    { l: "Safety", h: "#" },
                    { l: "Verified sellers", h: "#" },
                    { l: "Report", h: "#" },
                  ],
                },
              ].map((col) => (
                <div key={col.t}>
                  <div
                    style={{
                      fontSize: 11.5,
                      fontWeight: 600,
                      color: C.dim,
                      marginBottom: 10,
                      letterSpacing: "0.04em",
                      textTransform: "uppercase",
                    }}
                  >
                    {col.t}
                  </div>
                  {col.links.map((x: any) => (
                    <a
                      key={x.l}
                      href={x.h}
                      onClick={
                        x.action
                          ? (e) => {
                              e.preventDefault();
                              requireAuth(x.action, x.mode || "signin");
                            }
                          : undefined
                      }
                      style={{
                        display: "block",
                        fontSize: 13.5,
                        color: C.muted,
                        marginBottom: 7,
                        transition: "color 0.15s",
                      }}
                      onMouseEnter={(e) => (e.currentTarget.style.color = C.white)}
                      onMouseLeave={(e) => (e.currentTarget.style.color = C.muted)}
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
              borderTop: `1px solid ${C.border}`,
              paddingTop: 16,
              display: "flex",
              justifyContent: "space-between",
              fontSize: 12,
              color: C.dim,
              flexWrap: "wrap",
              gap: 8,
            }}
          >
            <span>© 2026 Selbuy</span>
            <span>Guest explore · Login to buy / bid / sell</span>
          </div>
        </div>
      </footer>

      <style>{`
        @media (max-width: 1024px) {
          .product-grid { grid-template-columns: repeat(3, 1fr) !important; }
          .nav-links { display: none !important; }
        }
        @media (max-width: 768px) {
          .product-grid { grid-template-columns: repeat(2, 1fr) !important; }
          .nav-cats { display: none !important; }
          .menu-btn { display: block !important; }
          .sell-btn { display: none !important; }
        }
        @media (max-width: 480px) {
          .product-grid { grid-template-columns: 1fr !important; }
        }
      `}</style>
    </div>
  );
}