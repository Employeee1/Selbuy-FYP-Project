const jwt = require("jsonwebtoken");
const supabase = require("../config/supabase");

/* ------------------------------------------------------------------
 * Short-lived in-memory caches (performance).
 * Every API request used to make 4 sequential database round trips
 * (user lookup + 3 permission lookups) before doing any real work.
 * Now the user record is reused for 15 s and permissions for 30 s.
 * Safety: any write request (POST/PUT/PATCH/DELETE) clears the caller's
 * own entries, and any write by an admin/staff clears everything, so
 * blocking a user or changing permissions still takes effect at once.
 * ------------------------------------------------------------------ */
const USER_TTL_MS = 15 * 1000;
const PERMISSION_TTL_MS = 30 * 1000;
const userCache = new Map();        // userId -> { user, expires }
const permissionCache = new Map();  // userId -> { permissions, expires }
let catalogCache = null;            // { pages, actions, expires }

function clearAuthCache(userId) {
  if (userId) {
    userCache.delete(String(userId));
    permissionCache.delete(String(userId));
    return;
  }
  userCache.clear();
  permissionCache.clear();
  catalogCache = null;
}
exports.clearAuthCache = clearAuthCache;

function clearCacheAfterWrite(req, res) {
  if (req.method === "GET" || req.method === "HEAD" || req.method === "OPTIONS") return;
  res.on("finish", () => {
    const role = String(req.user?.role || "").toLowerCase();
    if (role === "admin" || role === "staff") clearAuthCache();
    else clearAuthCache(req.user?.id);
  });
}

async function loadUser(userId) {
  const key = String(userId);
  const hit = userCache.get(key);
  if (hit && hit.expires > Date.now()) return { data: { ...hit.user }, error: null };

  let { data: user, error } = await supabase
    .from("users")
    .select("id, name, email, role, seller_type, status, permissions, created_at")
    .eq("id", userId)
    .single();

  if (error?.code === "42703" || error?.code === "PGRST204") {
    ({ data: user, error } = await supabase
      .from("users")
      .select("id, name, email, role, status, permissions, created_at")
      .eq("id", userId)
      .single());
    if (user) user.seller_type = null;
  }
  if (!error && user) userCache.set(key, { user: { ...user }, expires: Date.now() + USER_TTL_MS });
  return { data: user, error };
}

// Protect – JWT check + user load
exports.protect = async (req, res, next) => {
  try {
    let token;

    if (
      req.headers.authorization &&
      req.headers.authorization.startsWith("Bearer")
    ) {
      token = req.headers.authorization.split(" ")[1];
    }

    if (!token) {
      return res.status(401).json({
        success: false,
        message: "Not authorized. Token missing.",
      });
    }

    // Verify token
    const decoded = jwt.verify(token, process.env.JWT_SECRET);

    const { data: user, error } = await loadUser(decoded.id);

    if (error?.code === "PGRST116" || (!error && !user)) {
      return res.status(401).json({
        success: false,
        code: "SESSION_ACCOUNT_MISSING",
        message: "This session belongs to an account that no longer exists. Sign in again, or create a new account if yours was lost during the database reset.",
      });
    }
    if (error) {
      console.error("Account lookup failed while validating session:", error.message);
      return res.status(503).json({
        success: false,
        message: "Unable to validate your account right now. Please retry shortly.",
      });
    }

    if (["blocked", "inactive", "suspended"].includes(String(user.status).toLowerCase())) {
      return res.status(403).json({
        success: false,
        message: `Your account is ${user.status}.`,
      });
    }

    req.user = user;
    clearCacheAfterWrite(req, res);
    next();
  } catch (err) {
    const expired = err?.name === "TokenExpiredError";
    return res.status(401).json({
      success: false,
      code: expired ? "SESSION_EXPIRED" : "SESSION_INVALID",
      message: expired
        ? "Your session expired. Please sign in again."
        : "Your saved session is invalid. Please sign in again.",
    });
  }
};

exports.optionalProtect = (req, res, next) => {
  const authHeader = req.headers.authorization;
  if (!authHeader) return next();
  return exports.protect(req, res, next);
};

// Restrict to specific roles
exports.restrictTo = (...roles) => {
  const allowedRoles = roles.map((role) => role.toLowerCase());
  return (req, res, next) => {
    if (
      !req.user ||
      !allowedRoles.includes(String(req.user.role || "").toLowerCase())
    ) {
      return res.status(403).json({
        success: false,
        message: "You do not have permission to perform this action.",
      });
    }
    next();
  };
};

exports.getEffectivePermissions = async (user) => {
  if (!user?.id) return {};
  const cached = permissionCache.get(String(user.id));
  if (cached && cached.expires > Date.now()) return cached.permissions;
  const permissions = await computeEffectivePermissions(user);
  permissionCache.set(String(user.id), { permissions, expires: Date.now() + PERMISSION_TTL_MS });
  return permissions;
};

async function loadCatalog() {
  if (catalogCache && catalogCache.expires > Date.now()) {
    return [{ data: catalogCache.pages, error: null }, { data: catalogCache.actions, error: null }];
  }
  const result = await Promise.all([
    supabase.from("rbac_pages").select("id,key").eq("active", true),
    supabase.from("rbac_actions").select("id,key"),
  ]);
  if (!result[0].error && !result[1].error) {
    catalogCache = { pages: result[0].data, actions: result[1].data, expires: Date.now() + PERMISSION_TTL_MS };
  }
  return result;
}

async function computeEffectivePermissions(user) {
  const role = String(user.role || "").toLowerCase();
  const [{ data: pages, error: pagesError }, { data: actions, error: actionsError }] = await loadCatalog();
  if (pagesError || actionsError) {
    const missingCatalog = [pagesError, actionsError].some((error) =>
      ["PGRST205", "42P01", "42703"].includes(error?.code)
    );
    if (missingCatalog) {
      return user.permissions && typeof user.permissions === "object"
        ? user.permissions
        : {};
    }
    throw pagesError || actionsError;
  }

  const pageById = new Map((pages || []).map((page) => [page.id, page.key]));
  const actionById = new Map((actions || []).map((action) => [action.id, action.key]));
  const effective = {};
  for (const page of pages || []) effective[page.key] = {};

  // Role rules and per-user overrides are independent: fetch them together.
  const [roleResult, overrideResult] = await Promise.all([
    role !== "admin"
      ? supabase.from("role_permissions").select("page_id,action_id,allowed").eq("role", role)
      : Promise.resolve({ data: [], error: null }),
    supabase.from("user_permissions").select("page_id,action_id,allowed").eq("user_id", user.id),
  ]);

  if (role !== "admin") {
    const { data: roleRows, error: roleError } = roleResult;
    if (roleError) {
      if (["PGRST205", "42P01", "42703"].includes(roleError.code)) {
        return user.permissions && typeof user.permissions === "object"
          ? user.permissions
          : {};
      }
      throw roleError;
    }
    for (const row of roleRows || []) {
      const pageKey = pageById.get(row.page_id);
      const actionKey = actionById.get(row.action_id);
      if (pageKey && actionKey) effective[pageKey][actionKey] = row.allowed === true;
    }
  } else {
    for (const page of pages || []) {
      for (const action of actions || []) effective[page.key][action.key] = true;
    }
  }

  const { data: overrideRows, error: overrideError } = overrideResult;
  if (overrideError) {
    if (["PGRST205", "42P01", "42703"].includes(overrideError.code)) {
      return user.permissions && typeof user.permissions === "object"
        ? user.permissions
        : {};
    }
    throw overrideError;
  }
  for (const row of overrideRows || []) {
    const pageKey = pageById.get(row.page_id);
    const actionKey = actionById.get(row.action_id);
    if (pageKey && actionKey) effective[pageKey][actionKey] = row.allowed === true;
  }
  return effective;
}

exports.requirePermission = (module, action = "view") => async (req, res, next) => {
  const role = String(req.user?.role || "").toLowerCase();
  if (role === "admin") return next();

  try {
    const permissions = await exports.getEffectivePermissions(req.user);
    req.effectivePermissions = permissions;
    if (permissions?.[module]?.[action] === true) return next();
  } catch (error) {
    console.warn("[auth] dynamic permission lookup failed:", error.message);
  }

  return res.status(403).json({
    success: false,
    code: "PERMISSION_DENIED",
    message: `Missing permission: ${module}.${action}`,
  });
};
