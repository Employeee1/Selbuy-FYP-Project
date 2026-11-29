import { Navigate, Outlet, useLocation } from "react-router";

export default function AdminGuard() {
  const location = useLocation();
  const token = localStorage.getItem("token");
  let role = "";
  try {
    role = JSON.parse(localStorage.getItem("user") || "{}").role || "";
  } catch {
    role = "";
  }
  if (!token) return <Navigate to="/signin" replace />;
  if (role.toLowerCase() === "admin") return <Outlet />;
  let permissions: Record<string, Record<string, boolean>> = {};
  try { permissions = JSON.parse(localStorage.getItem("user") || "{}").permissions || {}; } catch { /* invalid cached user */ }
  const routeModule: Record<string, string> = {
    "/admin/dashboard": "dashboard",
    "/admin/users-managements": "users",
    "/admin/products": "products",
    "/admin/products/pending": "products",
    "/admin/categories": "products",
    "/admin/orders": "orders",
    "/admin/orders/pending": "orders",
    "/admin/bidding": "bidding",
    "/admin/payments": "payments",
    "/admin/analytics": "analytics",
    "/admin/reports": "reports",
    "/admin/notifications": "notifications",
    "/admin/settings": "site_settings",
  };
  const module = routeModule[location.pathname];
  if (role.toLowerCase() !== "staff" || !module || permissions[module]?.view !== true) {
    return <Navigate to="/buyer/dashboard" replace />;
  }
  return <Outlet />;
}
