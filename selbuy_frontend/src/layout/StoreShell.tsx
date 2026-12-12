import type { ReactNode } from "react";
import { Link, useLocation } from "react-router";
import { ArrowLeft, Compass, Gavel, Heart, Package, User, UserCog, Wallet } from "lucide-react";
import ProfileDropdown from "../components/header/ProfileDropdown";
import { ThemeToggleButton } from "../components/common/ThemeToggleButton";
import { useTheme } from "../context/ThemeContext";
import "./storeSkin.css";

/**
 * Standalone store page frame (no buyer panel) for shopper pages such as the wishlist and
 * orders, so they feel like part of the store, the same way checkout does.
 */
const PAGES = [
  { to: "/buyer/wishlist", label: "Wishlist", Icon: Heart },
  { to: "/buyer/orders", label: "My Orders", Icon: Package },
  { to: "/profile", label: "My Profile", Icon: UserCog },
  { to: "/buyer/dashboard", label: "My Account", Icon: User },
  { to: "/buyer/browse", label: "Browse", Icon: Compass },
  { to: "/buyer/wallet", label: "Purchases & Payments", Icon: Wallet },
  { to: "/buyer/my-wallet", label: "Wallet", Icon: Wallet },
  { to: "/buyer/bids", label: "My Bids", Icon: Gavel },
];

export default function StoreShell({
  children,
  title,
  bare = false,
}: {
  children: ReactNode;
  title?: string;
  /** the page brings its own width/padding */
  bare?: boolean;
}) {
  const { pathname } = useLocation();
  const current = PAGES.find((p) => pathname.startsWith(p.to));
  const TitleIcon = current?.Icon || Heart;
  const { settings } = useTheme();

  return (
    <div className="store-skin min-h-screen">
      <header className="sk-hdr">
        <div className="sk-hdr-nav">
          <div className="flex items-center gap-2">
            <Link to="/welcome" className="flex shrink-0 items-center" aria-label="Back to store">
              <img
                src={settings.logoUrl || "/images/logo/bv1.png"}
                alt={settings.systemName || "Selbuy"}
                style={{ display: "block", width: 118, height: 38, objectFit: "contain" }}
              />
            </Link>
            <Link to="/welcome" className="sk-link">
              <ArrowLeft size={17} /> <span className="hidden sm:inline">Back to store</span>
            </Link>
          </div>
          {title && (
            <div className="sk-title hidden items-center gap-2 md:flex">
              <span className="sk-title-ico">
                <TitleIcon size={17} />
              </span>
              {title}
            </div>
          )}
          <nav className="flex items-center gap-1">
            {/* Wishlist, Profile and My Account live inside the profile dropdown */}
            {current?.to !== "/buyer/orders" && (
              <Link to="/buyer/orders" className="sk-link">
                <Package size={16} /> <span className="hidden md:inline">My Orders</span>
              </Link>
            )}
            <ThemeToggleButton className="sk-ico" />
            <ProfileDropdown />
          </nav>
        </div>
      </header>
      {bare ? children : <main className="mx-auto max-w-7xl px-4 py-6 sm:px-6 md:py-8 lg:px-8">{children}</main>}
    </div>
  );
}
