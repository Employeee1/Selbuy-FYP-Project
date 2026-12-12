import { useEffect, useRef, useState } from "react";
import { Link, useLocation } from "react-router";
import { ChevronDown, Gavel, Heart, LayoutDashboard, LogOut, Package, Store, User, UserCog, Wallet } from "lucide-react";
import { BIDDING_ENABLED } from "../../lib/features";
import { roleLabel } from "../../lib/sellerType";

/**
 * Account menu used in the store header (Profile / My Account / Wishlist / My Orders pages).
 * Deliberately a copy of the Welcome page's account menu — same button, same list, same
 * colours (via the --sk-* variables from layout/storeSkin.css) — so it looks identical
 * on every store page.
 */

type StoredUser = { name?: string; full_name?: string; email?: string; role?: string; seller_type?: string | null };

function readStoredUser(): StoredUser | null {
  try {
    const raw = localStorage.getItem("user");
    return raw ? (JSON.parse(raw) as StoredUser) : null;
  } catch {
    return null;
  }
}

export function logoutUser() {
  try {
    localStorage.removeItem("user");
    localStorage.removeItem("token");
  } catch {
    /* ignore */
  }
  // full reload so cart / wishlist state is reset everywhere
  window.location.href = "/welcome";
}

/* same links and icons as ACCOUNT_LINKS / ACCOUNT_ICONS in pages/Welcome.tsx */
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

export default function ProfileDropdown() {
  const { pathname } = useLocation();
  const [open, setOpen] = useState(false);
  const [user, setUser] = useState<StoredUser | null>(() => readStoredUser());
  const wrapRef = useRef<HTMLDivElement>(null);

  const name = String(user?.name || user?.full_name || user?.email || "My Account");
  const role = String(user?.role || "buyer").toLowerCase();
  const links = ACCOUNT_LINKS[role] || ACCOUNT_LINKS.buyer;

  // pick up profile edits (name change) made on the profile page
  useEffect(() => {
    const load = () => setUser(readStoredUser());
    window.addEventListener("elexoft:user-updated", load);
    return () => window.removeEventListener("elexoft:user-updated", load);
  }, []);

  // close on outside click / Escape
  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (wrapRef.current && !wrapRef.current.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  // close when the route changes
  useEffect(() => setOpen(false), [pathname]);

  return (
    <div ref={wrapRef} style={{ position: "relative" }}>
      <button
        type="button"
        className="sk-ico"
        onClick={() => setOpen((o) => !o)}
        aria-label="Account menu"
        aria-haspopup="menu"
        aria-expanded={open}
        style={{ display: "inline-flex", alignItems: "center", gap: 6, fontSize: 13.5, fontWeight: 500, padding: "8px 10px", width: "auto" }}
      >
        <User size={16} />
        <span className="hidden sm:inline" style={{ maxWidth: 110, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
          {name.split(" ")[0]}
        </span>
        <ChevronDown size={14} style={{ transition: "transform .2s ease", transform: open ? "rotate(180deg)" : "none" }} />
      </button>

      {open && (
        <div role="menu" className="sk-menu">
          <div className="sk-menu-head">
            <div className="sk-menu-name">{name}</div>
            <div className="sk-menu-role">{role === "seller" ? roleLabel(user) : `${role} account`}</div>
          </div>
          {links.map((link, i) => {
            const LinkIcon = ACCOUNT_ICONS[link.href] || LayoutDashboard;
            return (
              <Link
                key={link.href}
                to={link.href}
                role="menuitem"
                onClick={() => setOpen(false)}
                className="sk-menu-item"
                style={{ animationDelay: `${0.03 + i * 0.035}s` }}
              >
                <LinkIcon size={15} className="sk-menu-ico" /> {link.label}
              </Link>
            );
          })}
          <button type="button" role="menuitem" onClick={logoutUser} className="sk-menu-logout">
            <LogOut size={15} /> Logout
          </button>
        </div>
      )}
    </div>
  );
}
