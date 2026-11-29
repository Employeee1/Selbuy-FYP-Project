import { useEffect, useState } from "react";
import { Navigate, Outlet, useLocation } from "react-router-dom";
import { API_BASE } from "../../lib/api";

type RoleGuardProps = {
  roles: string[];
  permission?: string;
  allowGuest?: boolean;
};

export default function RoleGuard({ roles, permission, allowGuest = false }: RoleGuardProps) {
  const location = useLocation();
  const token = localStorage.getItem("token");
  const [loaded, setLoaded] = useState(false);
  const [allowedByPermissions, setAllowedByPermissions] = useState(false);
  let role = "";
  try {
    role = String(JSON.parse(localStorage.getItem("user") || "{}").role || "")
      .trim()
      .toLowerCase();
  } catch {
    role = "";
  }

  useEffect(() => {
    if (role === "admin") {
      setLoaded(true);
      setAllowedByPermissions(true);
      return;
    }
    if (!token || !permission) {
      setLoaded(true);
      setAllowedByPermissions(true);
      return;
    }
    let active = true;
    setLoaded(false);
    fetch(`${API_BASE}/users/permissions/me`, {
      credentials: "include",
      headers: { Authorization: `Bearer ${token}` },
    })
      .then(async (response) => {
        if (!response.ok) throw new Error("Unable to load permissions");
        const payload = await response.json();
        if (!active) return;
        const [module, action = "view"] = permission.split(".");
        setAllowedByPermissions(payload?.permissions?.[module]?.[action] === true);
        setLoaded(true);
      })
      .catch(() => {
        if (!active) return;
        try {
          const cachedPermissions = JSON.parse(localStorage.getItem("user") || "{}").permissions || {};
          const [module, action = "view"] = permission.split(".");
          setAllowedByPermissions(cachedPermissions?.[module]?.[action] === true);
        } catch {
          setAllowedByPermissions(false);
        }
        setLoaded(true);
      });
    return () => { active = false; };
  }, [token, permission, location.pathname, role]);

  if (!token) {
    if (allowGuest) return <Outlet />;
    const next = `${location.pathname}${location.search}${location.hash}`;
    return <Navigate to={`/signin?next=${encodeURIComponent(next)}`} replace />;
  }
  if (!roles.includes(role)) {
    return <Navigate to={role === "admin" ? "/admin/dashboard" : "/buyer/dashboard"} replace />;
  }

  if (permission) {
    if (!loaded) return null;
    if (!allowedByPermissions) {
      const homePath = role === "seller"
        ? "/seller/dashboard"
        : role === "admin"
          ? "/admin/dashboard"
          : "/buyer/dashboard";
      return <Navigate to={location.pathname === homePath ? "/" : homePath} replace />;
    }
  }

  return <Outlet />;
}
