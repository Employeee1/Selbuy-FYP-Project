import { useState } from "react";
import { useLocation, useNavigate } from "react-router";
import { useSidebar } from "../context/SidebarContext";
import NotificationDropdown from "../components/header/OrderNotificationDropdown";
import UserDropdown from "../components/header/UserDropdown";
import { ThemeToggleButton } from "../components/common/ThemeToggleButton";
import { getSellerType } from "../lib/sellerType";

const AppHeader: React.FC = () => {
  const [isApplicationMenuOpen, setApplicationMenuOpen] = useState(false);
  const { isMobileOpen, toggleSidebar, toggleMobileSidebar } = useSidebar();
  const location = useLocation();
  const navigate = useNavigate();

  const role = (() => {
    try {
      return String(JSON.parse(localStorage.getItem("user") || "{}").role || "buyer").toLowerCase();
    } catch {
      return "buyer";
    }
  })();
  const isAdmin = role === "admin" || role === "staff";
  const settingsPath = isAdmin ? "/admin/settings" : role === "seller" ? "/seller/settings" : "/profile";

  const pageTitle = (() => {
    const path = location.pathname;
    const known: Record<string, string> = {
      "/admin/dashboard": "Dashboard",
      "/admin/orders": "Orders",
      "/admin/products": "Listings",
      "/admin/products/pending": "Listings",
      "/admin/users-managements": "Users",
      "/admin/payments": "Payments",
      "/admin/analytics": "Analytics",
      "/admin/settings": "Site Settings",
      "/admin/bidding": "Bidding",
      "/seller/dashboard": "Dashboard",
      "/seller/add-product": "Add Product",
      "/seller/chat": "Chat",
      "/seller/wallet": "Wallet",
      ...(role === "seller" && getSellerType() === "individual"
        ? { "/seller/products": "My Listings", "/seller/orders": "Order Requests" }
        : {}),
      "/buyer/dashboard": "My Account",
    };
    if (known[path]) return known[path];
    if (path === "/" || path === "/dashboard") return "Dashboard";
    if (path.includes("profile")) return "Profile";
    const parts = path.split("/").filter(Boolean);
    if (parts.length === 0) return "Dashboard";
    const last = parts[parts.length - 1];
    return last.replace(/-/g, " ").replace(/\b\w/g, (c) => c.toUpperCase());
  })();

  const handleToggle = () => {
    if (window.innerWidth >= 1024) {
      toggleSidebar();
    } else {
      toggleMobileSidebar();
    }
  };

  const toggleApplicationMenu = () => {
    setApplicationMenuOpen(!isApplicationMenuOpen);
  };

  return (
    <header className="relative z-20 w-full">
      <div className="relative">
        <div className="flex flex-col lg:flex-row items-center justify-between px-4 lg:px-8 pt-5 pb-6 gap-3">
          <div className="flex items-center gap-3 w-full lg:w-auto">
            {/* ===== YE BUTTON FIX KIYA HAI ===== */}
            <button
              className="flex items-center justify-center w-10 h-10 text-slate-700 border border-slate-300 rounded-xl hover:bg-slate-200/70 dark:text-white dark:border-white/25 dark:hover:bg-white/10 transition-colors"
              onClick={handleToggle}
              aria-label="Toggle Sidebar"
            >
              {isMobileOpen ? (
                // Close icon (mobile)
                <svg width="20" height="20" viewBox="0 0 24 24" fill="none">
                  <path
                    d="M6.22 6.22a.75.75 0 011.06 0L12 10.94l4.72-4.72a.75.75 0 111.06 1.06L13.06 12l4.72 4.72a.75.75 0 11-1.06 1.06L12 13.06l-4.72 4.72a.75.75 0 01-1.06-1.06L10.94 12 6.22 7.28a.75.75 0 010-1.06z"
                    fill="currentColor"
                  />
                </svg>
              ) : (
                // Hamburger icon
                <svg width="18" height="14" viewBox="0 0 16 12" fill="none">
                  <path
                    fillRule="evenodd"
                    d="M0.58 1c0-.41.34-.75.75-.75h13.34c.41 0 .75.34.75.75s-.34.75-.75.75H1.33A.75.75 0 01.58 1zM.58 11c0-.41.34-.75.75-.75h13.34c.41 0 .75.34.75.75s-.34.75-.75.75H1.33A.75.75 0 01.58 11zM1.33 5.25c-.41 0-.75.34-.75.75s.34.75.75.75h6.67c.41 0 .75-.34.75-.75s-.34-.75-.75-.75H1.33z"
                    fill="currentColor"
                  />
                </svg>
              )}
            </button>
            {/* ===== END FIX ===== */}
            <h1 className="text-2xl lg:text-[26px] font-semibold text-slate-900 dark:text-white dark:drop-shadow-md tracking-tight">
              {pageTitle}
            </h1>
          </div>

          <div
            className={`${
              isApplicationMenuOpen ? "flex" : "hidden"
            } lg:flex items-center gap-2 sm:gap-2.5 flex-wrap justify-end w-full lg:w-auto`}
          >

            <button
              onClick={() => navigate(settingsPath)}
              title="Settings"
              aria-label="Settings"
              className="flex items-center justify-center w-10 h-10 text-slate-600 hover:bg-slate-200/70 dark:text-white/90 dark:hover:bg-white/10 rounded-full transition-colors"
            >
              <svg
                className="w-5 h-5"
                fill="none"
                viewBox="0 0 24 24"
                stroke="currentColor"
                strokeWidth={1.8}
              >
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  d="M10.325 4.317c.426-1.756 2.924-1.756 3.35 0a1.724 1.724 0 002.573 1.066c1.543-.94 3.31.826 2.37 2.37a1.724 1.724 0 001.065 2.572c1.756.426 1.756 2.924 0 3.35a1.724 1.724 0 00-1.066 2.573c.94 1.543-.826 3.31-2.37 2.37a1.724 1.724 0 00-2.572 1.065c-.426 1.756-2.924 1.756-3.35 0a1.724 1.724 0 00-2.573-1.066c-1.543.94-3.31-.826-2.37-2.37a1.724 1.724 0 00-1.065-2.572c-1.756-.426-1.756-2.924 0-3.35a1.724 1.724 0 001.066-2.573c-.94-1.543.826-3.31 2.37-2.37.996.608 2.296.07 2.572-1.065z"
                />
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  d="M15 12a3 3 0 11-6 0 3 3 0 016 0z"
                />
              </svg>
            </button>

            <ThemeToggleButton className="flex h-10 w-10 items-center justify-center rounded-full text-slate-600 transition-colors hover:bg-slate-200/70 dark:text-white/90 dark:hover:bg-white/10" />
            <div className="relative text-slate-700 dark:text-white">
              <NotificationDropdown />
            </div>
            <div className="relative text-slate-700 dark:text-white">
              <UserDropdown />
            </div>
          </div>

          <button
            onClick={toggleApplicationMenu}
            className="lg:hidden absolute right-4 top-5 flex items-center justify-center w-10 h-10 text-slate-700 rounded-xl hover:bg-slate-200/70 dark:text-white dark:hover:bg-white/10"
          >
            <svg width="22" height="22" viewBox="0 0 24 24" fill="none">
              <path
                fillRule="evenodd"
                d="M5.999 10.495c.828 0 1.5.672 1.5 1.5v.01c0 .828-.672 1.5-1.5 1.5s-1.5-.672-1.5-1.5v-.01c0-.828.672-1.5 1.5-1.5zm12 0c.828 0 1.5.672 1.5 1.5v.01c0 .828-.672 1.5-1.5 1.5s-1.5-.672-1.5-1.5v-.01c0-.828.672-1.5 1.5-1.5zM13.5 12c0-.828-.672-1.5-1.5-1.5s-1.5.672-1.5 1.5v.01c0 .828.672 1.5 1.5 1.5s1.5-.672 1.5-1.5V12z"
                fill="currentColor"
              />
            </svg>
          </button>
        </div>

      </div>

    </header>
  );
};

export default AppHeader;
