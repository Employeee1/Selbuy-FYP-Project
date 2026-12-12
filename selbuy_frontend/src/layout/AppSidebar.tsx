import { BIDDING_ENABLED } from "../lib/features";
import { useCallback, useEffect, useRef, useState } from "react";
import { Link, useLocation, useNavigate } from "react-router";
import { useSidebar } from "../context/SidebarContext";
import { useTheme } from "../context/ThemeContext";
import { API_BASE } from "../lib/api";
import { getSellerType, type SellerType } from "../lib/sellerType";

/* -------------------- Icons (Professional Lucide-style) -------------------- */
const IconDashboard = ({ className = "" }: { className?: string }) => (
  <svg className={className} width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
    <rect x="3" y="3" width="7" height="7" rx="1.5" />
    <rect x="14" y="3" width="7" height="7" rx="1.5" />
    <rect x="3" y="14" width="7" height="7" rx="1.5" />
    <rect x="14" y="14" width="7" height="7" rx="1.5" />
  </svg>
);

const IconMarketplace = ({ className = "" }: { className?: string }) => (
  <svg className={className} width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
    <path d="M6 2L3 6v14a2 2 0 002 2h14a2 2 0 002-2V6l-3-4z" />
    <line x1="3" y1="6" x2="21" y2="6" />
    <path d="M16 10a4 4 0 01-8 0" />
  </svg>
);

const IconOrders = ({ className = "" }: { className?: string }) => (
  <svg className={className} width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
    <path d="M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2" />
    <rect x="9" y="3" width="6" height="4" rx="1" />
    <line x1="9" y1="12" x2="15" y2="12" />
    <line x1="9" y1="16" x2="13" y2="16" />
  </svg>
);


const IconChat = ({ className = "" }: { className?: string }) => (
  <svg className={className} width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
    <path d="M21 15a2 2 0 01-2 2H7l-4 4V5a2 2 0 012-2h14a2 2 0 012 2z" />
  </svg>
);

const IconWallet = ({ className = "" }: { className?: string }) => (
  <svg className={className} width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
    <path d="M20 7H5a2 2 0 010-4h13v4" />
    <path d="M3 5v14a2 2 0 002 2h15a1 1 0 001-1V8a1 1 0 00-1-1" />
    <circle cx="16.5" cy="14" r="1.2" />
  </svg>
);

const IconBidding = ({ className = "" }: { className?: string }) => (
  <svg className={className} width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
    <polyline points="22 7 13.5 15.5 8.5 10.5 2 17" />
    <polyline points="16 7 22 7 22 13" />
  </svg>
);

const IconCart = ({ className = "" }: { className?: string }) => (
  <svg className={className} width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
    <circle cx="9" cy="21" r="1" />
    <circle cx="20" cy="21" r="1" />
    <path d="M1 1h4l2.68 13.39a2 2 0 002 1.61h9.72a2 2 0 002-1.61L23 6H6" />
  </svg>
);

const IconSettings = ({ className = "" }: { className?: string }) => (
  <svg className={className} width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
    <circle cx="12" cy="12" r="3" />
    <path d="M19.4 15a1.65 1.65 0 00.33 1.82l.06.06a2 2 0 010 2.83 2 2 0 01-2.83 0l-.06-.06a1.65 1.65 0 00-1.82-.33 1.65 1.65 0 00-1 1.51V21a2 2 0 01-4 0v-.09A1.65 1.65 0 009 19.4a1.65 1.65 0 00-1.82.33l-.06.06a2 2 0 01-2.83-2.83l.06-.06A1.65 1.65 0 004.68 15a1.65 1.65 0 00-1.51-1H3a2 2 0 010-4h.09A1.65 1.65 0 004.6 9a1.65 1.65 0 00-.33-1.82l-.06-.06a2 2 0 012.83-2.83l.06.06A1.65 1.65 0 009 4.68a1.65 1.65 0 001-1.51V3a2 2 0 014 0v.09a1.65 1.65 0 001 1.51 1.65 1.65 0 001.82-.33l.06-.06a2 2 0 012.83 2.83l-.06.06A1.65 1.65 0 0019.4 9a1.65 1.65 0 001.51 1H21a2 2 0 010 4h-.09a1.65 1.65 0 00-1.51 1z" />
  </svg>
);

const IconLogout = ({ className = "" }: { className?: string }) => (
  <svg className={className} width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
    <path d="M9 21H5a2 2 0 01-2-2V5a2 2 0 012-2h4" />
    <polyline points="16 17 21 12 16 7" />
    <line x1="21" y1="12" x2="9" y2="12" />
  </svg>
);

const IconUsers = ({ className = "" }: { className?: string }) => (
  <svg className={className} width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
    <path d="M17 21v-2a4 4 0 00-4-4H5a4 4 0 00-4 4v2" />
    <circle cx="9" cy="7" r="4" />
    <path d="M23 21v-2a4 4 0 00-3-3.87M16 3.13a4 4 0 010 7.75" />
  </svg>
);

const IconProducts = ({ className = "" }: { className?: string }) => (
  <svg className={className} width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
    <path d="M21 16V8a2 2 0 00-1-1.73l-7-4a2 2 0 00-2 0l-7 4A2 2 0 003 8v8a2 2 0 001 1.73l7 4a2 2 0 002 0l7-4A2 2 0 0021 16z" />
    <polyline points="3.27 6.96 12 12.01 20.73 6.96" />
    <line x1="12" y1="22.08" x2="12" y2="12" />
  </svg>
);

const IconAnalytics = ({ className = "" }: { className?: string }) => (
  <svg className={className} width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
    <line x1="18" y1="20" x2="18" y2="10" />
    <line x1="12" y1="20" x2="12" y2="4" />
    <line x1="6" y1="20" x2="6" y2="14" />
  </svg>
);

const IconEarnings = ({ className = "" }: { className?: string }) => (
  <svg className={className} width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
    <line x1="12" y1="1" x2="12" y2="23" />
    <path d="M17 5H9.5a3.5 3.5 0 000 7h5a3.5 3.5 0 010 7H6" />
  </svg>
);

const IconPayments = ({ className = "" }: { className?: string }) => (
  <svg className={className} width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
    <rect x="1" y="4" width="22" height="16" rx="2" ry="2" />
    <line x1="1" y1="10" x2="23" y2="10" />
  </svg>
);



const IconChevron = ({ className = "" }: { className?: string }) => (
  <svg className={className} width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
    <polyline points="6 9 12 15 18 9" />
  </svg>
);

const IconDot = ({ active = false }) => (
  <span style={{
    width: 6, height: 6, borderRadius: "50%", display: "inline-block", flexShrink: 0,
    background: active ? "#6366f1" : "#d1d5db",
  }} />
);

/* -------------------- Types -------------------- */
type SubNavItem = { name: string; path: string; permission?: string };
type NavItem = {
  name: string;
  icon: React.ReactNode;
  path?: string;
  permission?: string;
  subItems?: SubNavItem[];
  /** Small label next to the name, e.g. "Soon" for Phase 2 features. */
  badge?: string;
};

/* -------------------- Permission Helper -------------------- */
const hasPermission = (user: any, permKey?: string): boolean => {
  if (!permKey) return true;
  if (!user) return false;
  const role = String(user.role || "").toLowerCase();
  if (role === "admin") return true;
  const [module, action = "view"] = permKey.split(".");
  const modulePerms = user.permissions[module];
  return typeof modulePerms?.[action] === "boolean" && modulePerms[action] === true;
};

/* -------------------- Nav Config -------------------- */
const getNavItems = (role: string, sellerType: SellerType): NavItem[] => {
  const r = (role || "buyer").toLowerCase();

  // Admin panel: flat, e-commerce style menu (no single-item dropdowns)
  if (r === "admin" || r === "staff") return [
    { name: "Dashboard", icon: <IconDashboard />, path: "/admin/dashboard", permission: "dashboard.view" },
    { name: "Orders", icon: <IconOrders />, path: "/admin/orders", permission: "orders.view" },
    { name: "Listings", icon: <IconProducts />, path: "/admin/products", permission: "products.view" },
    { name: "Users", icon: <IconUsers />, path: "/admin/users-managements", permission: "users.view" },
    { name: "Payments", icon: <IconPayments />, path: "/admin/payments", permission: "payments.view" },
    { name: "Bidding", icon: <IconBidding />, path: "/admin/bidding", permission: "bidding.view" },
    { name: "Analytics", icon: <IconAnalytics />, path: "/admin/analytics", permission: "analytics.view" },
    { name: "Site Settings", icon: <IconSettings />, path: "/admin/settings", permission: "site_settings.view" },
  ];

  // Individual seller: a simple panel for selling own used items (no dashboard, analytics or earnings)
  if (r === "seller" && sellerType === "individual") return [
    { name: "My Listings", icon: <IconProducts />, path: "/seller/products", permission: "products.view" },
    { name: "Order Requests", icon: <IconOrders />, path: "/seller/orders", permission: "orders.view" },
    BIDDING_ENABLED
      ? { name: "Bidding", icon: <IconBidding />, path: "/seller/bidding", permission: "bidding.view" }
      : { name: "Bidding", icon: <IconBidding />, path: "/seller/bidding", badge: "Soon" },
    { name: "Chat", icon: <IconChat />, path: "/seller/chat", badge: "Soon" },
    { name: "Wallet", icon: <IconWallet />, path: "/seller/wallet", badge: "Soon" },
    { name: "Browse Marketplace", icon: <IconMarketplace />, path: "/welcome" },
    { name: "Settings", icon: <IconSettings />, path: "/seller/settings", permission: "settings.view" },
  ];

  // Business seller: full shop panel (auctions are for individual sellers only)
  if (r === "seller") return [
    { name: "Dashboard", icon: <IconDashboard />, path: "/seller/dashboard", permission: "dashboard.view" },
    { name: "Products", icon: <IconProducts />, path: "/seller/products", permission: "products.view" },
    { name: "Orders", icon: <IconOrders />, path: "/seller/orders", permission: "orders.view" },
    { name: "Analytics", icon: <IconAnalytics />, path: "/seller/analytics", permission: "analytics.view" },
    { name: "Earnings", icon: <IconEarnings />, path: "/seller/earnings", permission: "earnings.view" },
    { name: "Settings", icon: <IconSettings />, path: "/seller/settings", permission: "settings.view" },
  ];

  // ✅ BUYER — Wallet removed, My Cart added as direct link, Settings direct link (no submenu)
  return [
    // Storefront first: buyers shop on the store, this panel is their "My Account" area
    { name: "Back to Store", icon: <IconMarketplace />, path: "/welcome" },
    { name: "My Account", icon: <IconDashboard />, path: "/buyer/dashboard", permission: "dashboard.view" },
    {
      name: "Marketplace", icon: <IconMarketplace />, permission: "marketplace.view",
      subItems: [
        { name: "Browse", path: "/buyer/browse", permission: "marketplace.view" },
        { name: "Wishlist", path: "/buyer/wishlist", permission: "wishlist.view" },
      ],
    },
    {
      name: "Orders", icon: <IconOrders />, permission: "orders.view",
      subItems: [
        { name: "All Orders", path: "/buyer/orders", permission: "orders.view" },
      ],
    },
    {
      name: "Bidding", icon: <IconBidding />, permission: "bidding.view",
      subItems: [
        { name: "My Bids", path: "/buyer/bids", permission: "bidding.view" },
      ],
    },
    // ✅ My Cart — direct link, NO dropdown
    { name: "My Cart", icon: <IconCart />, path: "/cart" },
    { name: "Purchases & payments", icon: <IconPayments />, path: "/buyer/wallet", permission: "wallet.view" },
    { name: "Wallet", icon: <IconWallet />, path: "/buyer/my-wallet", permission: "wallet.view", badge: "Soon" },
    // ✅ Settings — direct link, NO submenu (no dropdown neeche)
    { name: "User Profile", icon: <IconSettings />, path: "/profile", permission: "profile.view" },
  ];
};

/* -------------------- Component -------------------- */
const AppSidebar: React.FC = () => {
  const { isExpanded, isMobileOpen, isHovered, setIsHovered } = useSidebar();
  const { settings: siteSettings } = useTheme();
  const location = useLocation();
  const navigate = useNavigate();
  const [user, setUser] = useState<any>(null);
  const [navItems, setNavItems] = useState<NavItem[]>([]);
  const [openSubmenu, setOpenSubmenu] = useState<number | null>(null);
  const [subMenuHeight, setSubMenuHeight] = useState<Record<number, number>>({});
  const subMenuRefs = useRef<Record<number, HTMLDivElement | null>>({});

  useEffect(() => {
    let active = true;
    /** Builds the menu from a user object (no network). */
    const render = (effectiveUser: any) => {
      if (!active) return;
      if (!effectiveUser) { setNavItems([]); return; }
      setUser(effectiveUser);
      const rawItems = getNavItems(effectiveUser.role || "buyer", getSellerType(effectiveUser)).filter((item) => BIDDING_ENABLED || item.permission !== "bidding.view");
      const filtered = rawItems.map((item) => {
        if (item.permission && !hasPermission(effectiveUser, item.permission)) return null;
        if (item.subItems) {
          const allowed = item.subItems.filter((s) => hasPermission(effectiveUser, s.permission));
          if (allowed.length === 0) return null;
          return { ...item, subItems: allowed };
        }
        return item;
      }).filter(Boolean) as NavItem[];
      setNavItems(filtered);
    };
    const readCached = () => {
      try { return JSON.parse(localStorage.getItem("user") || "null"); } catch { return null; }
    };
    /** Re-renders from the saved user right away (no waiting on the server). */
    const fromCache = () => render(readCached());
    /** Refreshes permissions from the server in the background, then re-renders. */
    let lastRefresh = 0;
    const refresh = async () => {
      const parsed = readCached();
      if (!parsed) { render(null); return; }
      const token = localStorage.getItem("token") || parsed.token || "";
      if (!token || Date.now() - lastRefresh < 60_000) return;
      lastRefresh = Date.now();
      try {
        const response = await fetch(`${API_BASE}/users/permissions/me`, {
          credentials: "include",
          headers: { Authorization: `Bearer ${token}` },
          cache: "no-store",
        });
        if (!response.ok) return;
        const payload = await response.json();
        const effectiveUser = { ...readCached(), permissions: payload.permissions || {} };
        localStorage.setItem("user", JSON.stringify(effectiveUser));
        render(effectiveUser);
      } catch {
        // Keep the last cached effective permissions.
      }
    };
    fromCache();       // menu appears immediately
    void refresh();    // then updates quietly if permissions changed
    // SessionValidator already fetched fresh permissions before firing this event.
    window.addEventListener("elexoft:user-updated", fromCache);
    window.addEventListener("storage", fromCache);
    window.addEventListener("focus", refresh);
    return () => {
      active = false;
      window.removeEventListener("elexoft:user-updated", fromCache);
      window.removeEventListener("focus", refresh);
      window.removeEventListener("storage", fromCache);
    };
  }, []);

  const isActive = useCallback(
    (path: string) => location.pathname === path || (path.startsWith("/admin/") && path !== "/admin/dashboard" && location.pathname.startsWith(`${path}/`)),
    [location.pathname]
  );
  const isParentActive = useCallback((nav: NavItem) =>
    (nav.path && isActive(nav.path)) || (nav.subItems?.some((s) => isActive(s.path)) ?? false),
    [isActive]
  );

  useEffect(() => {
    let matched = false;
    navItems.forEach((nav, i) => {
      nav.subItems?.forEach((sub) => {
        if (isActive(sub.path)) { setOpenSubmenu(i); matched = true; }
      });
    });
    if (!matched) setOpenSubmenu(null);
  }, [location, isActive, navItems]);

  useEffect(() => {
    if (openSubmenu !== null && subMenuRefs.current[openSubmenu]) {
      setSubMenuHeight((prev) => ({
        ...prev,
        [openSubmenu]: subMenuRefs.current[openSubmenu]?.scrollHeight || 0,
      }));
    }
  }, [openSubmenu]);

  const handleLogout = () => {
    localStorage.removeItem("user");
    localStorage.removeItem("token");
    navigate("/signin");
  };

  const showLabels = isExpanded || isHovered || isMobileOpen;

  const roleGradient: Record<string, string> = {
    admin: "from-rose-500 to-pink-600",
    seller: "from-emerald-500 to-teal-600",
    buyer: "from-blue-500 to-indigo-600",
  };
  const grad = roleGradient[(user?.role || "buyer").toLowerCase()] || roleGradient.buyer;

  return (
    <aside
      className={`fixed top-4 bottom-4 left-4 flex flex-col bg-white dark:bg-gray-900 border border-gray-100 dark:border-gray-800
        rounded-2xl shadow-[0_4px_24px_rgba(0,0,0,0.09)] transition-all duration-300 ease-in-out z-50 overflow-hidden
        ${isExpanded || isMobileOpen ? "w-[252px]" : isHovered ? "w-[252px]" : "w-[72px]"}
        ${isMobileOpen ? "translate-x-0" : "-translate-x-[calc(100%+16px)] lg:translate-x-0"}`}
      onMouseEnter={() => !isExpanded && setIsHovered(true)}
      onMouseLeave={() => setIsHovered(false)}
    >
      {/* Logo */}
      <div className={`px-4 pt-5 pb-4 flex items-center gap-3 border-b border-gray-100 dark:border-gray-800 ${!showLabels ? "lg:justify-center lg:px-0" : ""}`}>
        <Link to="/" className="flex items-center gap-3 shrink-0">
          {siteSettings.logoUrl ? (
            <span className="flex h-9 w-9 shrink-0 items-center justify-center overflow-hidden rounded-xl bg-white dark:bg-gray-900 shadow-md">
              <img src={siteSettings.logoUrl} alt="" className="h-full w-full object-contain" />
            </span>
          ) : (
            <span className={`flex items-center justify-center w-9 h-9 rounded-xl bg-gradient-to-br ${grad} text-white font-bold text-base shadow-md shrink-0`}>
              {(siteSettings.systemName || "Selbuy").slice(0, 1).toUpperCase()}
            </span>
          )}
          {showLabels && (
            <div className="flex flex-col leading-tight">
              <span className="text-[15px] font-bold text-gray-900 dark:text-white tracking-tight">{siteSettings.systemName || "Selbuy"}</span>
              <span className="text-[10px] font-semibold text-gray-400 dark:text-gray-500 tracking-widest uppercase">
                {user?.role ? `${user.role} Panel` : "Marketplace"}
              </span>
            </div>
          )}
        </Link>
      </div>

      {/* Nav */}
      <div className="flex-1 flex flex-col overflow-y-auto px-3 pt-3 pb-2 custom-scrollbar">
        {showLabels && (
          <p className="text-[10px] font-bold text-gray-400 dark:text-gray-500 tracking-widest uppercase px-2 mb-2">
            Navigation
          </p>
        )}

        <ul className="flex flex-col gap-0.5">
          {navItems.map((nav, index) => {
            const active = isParentActive(nav);
            const open = openSubmenu === index;

            return (
              <li key={nav.name}>
                {nav.subItems && nav.subItems.length > 0 ? (
                  // Has dropdown
                  <button
                    onClick={() => setOpenSubmenu((prev) => prev === index ? null : index)}
                    className={`group flex items-center gap-3 w-full rounded-xl px-2.5 py-2.5 text-[13px] font-medium transition-all duration-150
                      ${active ? "bg-indigo-50 dark:bg-indigo-500/10 text-indigo-700 dark:text-indigo-300" : "text-gray-600 dark:text-gray-300 hover:bg-gray-50 dark:hover:bg-gray-800 hover:text-gray-900 dark:hover:text-white"}
                      ${!showLabels ? "lg:justify-center" : ""}`}
                  >
                    <span className={`flex items-center justify-center w-8 h-8 rounded-lg shrink-0 transition-colors
                      ${active ? "bg-indigo-100 text-indigo-600 dark:bg-indigo-500/20 dark:text-indigo-300" : "bg-gray-50 dark:bg-gray-800 text-gray-500 dark:text-gray-400 group-hover:bg-gray-100 dark:group-hover:bg-gray-700"}`}>
                      {nav.icon}
                    </span>
                    {showLabels && (
                      <>
                        <span className="truncate flex-1 text-left">{nav.name}</span>
                        <IconChevron className={`ml-auto shrink-0 transition-transform duration-200 ${open ? "rotate-180 text-indigo-400" : "text-gray-300"}`} />
                      </>
                    )}
                  </button>
                ) : (
                  // Direct link — NO dropdown
                  nav.path && (
                    <Link
                      to={nav.path}
                      className={`group flex items-center gap-3 rounded-xl px-2.5 py-2.5 text-[13px] font-medium transition-all duration-150
                        ${active ? "bg-indigo-50 dark:bg-indigo-500/10 text-indigo-700 dark:text-indigo-300" : "text-gray-600 dark:text-gray-300 hover:bg-gray-50 dark:hover:bg-gray-800 hover:text-gray-900 dark:hover:text-white"}
                        ${!showLabels ? "lg:justify-center" : ""}`}
                    >
                      <span className={`flex items-center justify-center w-8 h-8 rounded-lg shrink-0 transition-colors
                        ${active ? "bg-indigo-100 text-indigo-600 dark:bg-indigo-500/20 dark:text-indigo-300" : "bg-gray-50 dark:bg-gray-800 text-gray-500 dark:text-gray-400 group-hover:bg-gray-100 dark:group-hover:bg-gray-700"}`}>
                        {nav.icon}
                      </span>
                      {showLabels && <span className="truncate">{nav.name}</span>}
                      {showLabels && nav.badge && (
                        <span className="ml-auto shrink-0 rounded-full bg-amber-50 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-amber-700 dark:bg-amber-500/15 dark:text-amber-300">
                          {nav.badge}
                        </span>
                      )}
                    </Link>
                  )
                )}

                {/* Submenu */}
                {nav.subItems && nav.subItems.length > 0 && showLabels && (
                  <div
                    ref={(el) => { subMenuRefs.current[index] = el; }}
                    className="overflow-hidden transition-all duration-300 ease-in-out"
                    style={{ height: open ? `${subMenuHeight[index] || 0}px` : "0px" }}
                  >
                    <ul className="mt-1 mb-1 ml-[46px] space-y-0.5">
                      {nav.subItems.map((sub) => {
                        const subActive = isActive(sub.path);
                        return (
                          <li key={sub.name}>
                            <Link
                              to={sub.path}
                              className={`flex items-center gap-2.5 rounded-lg px-3 py-[7px] text-[12.5px] font-medium transition-all duration-150
                                ${subActive ? "bg-indigo-50 dark:bg-indigo-500/10 text-indigo-700 dark:text-indigo-300" : "text-gray-500 dark:text-gray-400 hover:text-gray-800 dark:hover:text-white hover:bg-gray-50 dark:hover:bg-gray-800"}`}
                            >
                              <IconDot active={subActive} />
                              <span className="truncate">{sub.name}</span>
                            </Link>
                          </li>
                        );
                      })}
                    </ul>
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      </div>

      {/* Logout — seller panel me nahi (header ke profile dropdown me "Sign out" hai) */}
      {(user?.role || "").toLowerCase() !== "seller" && (
      <div className="px-3 pb-4 pt-2 border-t border-gray-100 dark:border-gray-800">
        <button
          onClick={handleLogout}
          className={`group flex items-center gap-3 w-full rounded-xl px-2.5 py-2.5 text-[13px] font-medium
            text-gray-500 dark:text-gray-400 hover:bg-red-50 dark:hover:bg-red-500/10 hover:text-red-600 transition-all duration-150
            ${!showLabels ? "lg:justify-center" : ""}`}
        >
          <span className="flex items-center justify-center w-8 h-8 rounded-lg bg-gray-50 dark:bg-gray-800 text-gray-500 dark:text-gray-400 group-hover:bg-red-100 group-hover:text-red-500 shrink-0 transition-colors">
            <IconLogout />
          </span>
          {showLabels && <span>Logout</span>}
        </button>
      </div>
      )}
    </aside>
  );
};

export default AppSidebar;
