const supabase = require("../config/supabase");
const { getEffectivePermissions } = require("../middleware/auth");

exports.getCatalog = async (req, res) => {
  try {
    const [{ data: pages, error: pagesError }, { data: actions, error: actionsError }] = await Promise.all([
      supabase.from("rbac_pages").select("id,key,label,route,sidebar_group,icon,sort_order,active").eq("active", true).order("sort_order"),
      supabase.from("rbac_actions").select("id,key,label,sort_order").order("sort_order"),
    ]);
    if (pagesError) throw pagesError;
    if (actionsError) throw actionsError;
    return res.json({ success: true, pages: pages || [], actions: actions || [] });
  } catch (error) {
    return res.status(500).json({ success: false, message: error.message || "Unable to load permission catalog" });
  }
};

exports.getMyPermissions = async (req, res) => {
  try {
    const permissions = await getEffectivePermissions(req.user);
    return res.json({ success: true, permissions, role: req.user.role, user: req.user });
  } catch (error) {
    return res.status(500).json({ success: false, message: error.message || "Unable to load permissions" });
  }
};

exports.updatePermissions = async (req, res) => {
  try {
    const { id } = req.params;
    const { permissions } = req.body;

    if (!id) {
      return res.status(400).json({
        success: false,
        message: "User ID is required",
      });
    }

    if (!permissions || typeof permissions !== "object") {
      return res.status(400).json({
        success: false,
        message: "permissions object is required",
      });
    }

    const [{ data: pages, error: pagesError }, { data: actions, error: actionsError }] = await Promise.all([
      supabase.from("rbac_pages").select("id,key").eq("active", true),
      supabase.from("rbac_actions").select("id,key"),
    ]);
    if (pagesError) throw pagesError;
    if (actionsError) throw actionsError;
    const pageByKey = new Map((pages || []).map((page) => [page.key, page]));
    const actionByKey = new Map((actions || []).map((action) => [action.key, action]));
    for (const [pageKey, pageActions] of Object.entries(permissions)) {
      if (!pageByKey.has(pageKey) || !pageActions || typeof pageActions !== "object" || Array.isArray(pageActions)) {
        return res.status(400).json({ success: false, message: `Unknown permission page: ${pageKey}` });
      }
      for (const [actionKey, value] of Object.entries(pageActions)) {
        if (!actionByKey.has(actionKey) || typeof value !== "boolean") {
          return res.status(400).json({ success: false, message: `Invalid permission value: ${pageKey}.${actionKey}` });
        }
      }
    }

    const { data: target, error: lookupError } = await supabase
      .from("users")
      .select("id, role")
      .eq("id", id)
      .maybeSingle();
    if (lookupError) throw lookupError;
    if (!target) {
      return res.status(404).json({ success: false, message: "User not found" });
    }
    if (target.role === "admin") {
      return res.status(403).json({ success: false, message: "Administrator permissions cannot be reassigned" });
    }

    const { error: deleteError } = await supabase
      .from("user_permissions")
      .delete()
      .eq("user_id", id);
    if (deleteError) throw deleteError;

    const overrideRows = [];
    for (const [pageKey, pageActions] of Object.entries(permissions)) {
      const page = pageByKey.get(pageKey);
      if (!page) continue;
      for (const [actionKey, allowed] of Object.entries(pageActions)) {
        const action = actionByKey.get(actionKey);
        if (!action) continue;
        overrideRows.push({
          user_id: id,
          page_id: page.id,
          action_id: action.id,
          allowed: allowed === true,
          updated_by: req.user.id,
          updated_at: new Date().toISOString(),
        });
      }
    }
    if (overrideRows.length) {
      const { error: insertError } = await supabase
        .from("user_permissions")
        .insert(overrideRows);
      if (insertError) throw insertError;
    }

    const { data, error } = await supabase
      .from("users")
      .update({
        permissions: permissions,
        updated_at: new Date().toISOString(),
      })
      .eq("id", id)
      .select("id, name, email, role, permissions, status")
      .single();

    if (error) {
      console.error("Supabase update error:", error);
      return res.status(500).json({
        success: false,
        message: error.message,
      });
    }

    if (String(req.user?.id) === String(id)) {
      res.set("Cache-Control", "no-store");
    }

    return res.status(200).json({
      success: true,
      message: "Permissions updated successfully",
      user: data,
    });
  } catch (err) {
    console.error("updatePermissions catch error:", err);
    return res.status(500).json({
      success: false,
      message: err.message || "Failed to update permissions",
    });
  }
};

exports.getPermissions = async (req, res) => {
  try {
    const { id } = req.params;

    const { data, error } = await supabase
      .from("users")
      .select("id, name, email, role, permissions")
      .eq("id", id)
      .single();

    if (error) {
      return res.status(500).json({
        success: false,
        message: error.message,
      });
    }

    const effectivePermissions = await getEffectivePermissions(data);
    return res.status(200).json({
      success: true,
      user: { ...data, effectivePermissions },
    });
  } catch (err) {
    return res.status(500).json({
      success: false,
      message: err.message,
    });
  }
};

exports.getRolePermissions = async (req, res) => {
  try {
    const role = String(req.params.role || "").trim().toLowerCase();
    if (!role) return res.status(400).json({ success: false, message: "Role is required" });

    const [{ data: pages, error: pagesError }, { data: actions, error: actionsError }, { data: rows, error: rowsError }] = await Promise.all([
      supabase.from("rbac_pages").select("id,key,label,route,sidebar_group,sort_order").eq("active", true).order("sort_order"),
      supabase.from("rbac_actions").select("id,key,label,sort_order").order("sort_order"),
      supabase.from("role_permissions").select("page_id,action_id,allowed").eq("role", role),
    ]);
    if (pagesError) throw pagesError;
    if (actionsError) throw actionsError;
    if (rowsError) throw rowsError;

    const actionById = new Map((actions || []).map((action) => [action.id, action.key]));
    const pageById = new Map((pages || []).map((page) => [page.id, page.key]));
    const permissions = {};
    for (const page of pages || []) permissions[page.key] = {};
    for (const row of rows || []) {
      const pageKey = pageById.get(row.page_id);
      const actionKey = actionById.get(row.action_id);
      if (pageKey && actionKey) permissions[pageKey][actionKey] = row.allowed === true;
    }
    return res.json({ success: true, role, permissions, pages: pages || [], actions: actions || [] });
  } catch (error) {
    return res.status(500).json({ success: false, message: error.message || "Unable to load role permissions" });
  }
};

exports.updateRolePermissions = async (req, res) => {
  try {
    const role = String(req.params.role || "").trim().toLowerCase();
    const { permissions } = req.body;
    if (!role) return res.status(400).json({ success: false, message: "Role is required" });
    if (!permissions || typeof permissions !== "object" || Array.isArray(permissions)) {
      return res.status(400).json({ success: false, message: "Permissions object is required" });
    }
    if (role === "admin") {
      return res.status(403).json({ success: false, message: "Administrator permissions cannot be reassigned" });
    }

    const [{ data: pages, error: pagesError }, { data: actions, error: actionsError }] = await Promise.all([
      supabase.from("rbac_pages").select("id,key").eq("active", true),
      supabase.from("rbac_actions").select("id,key"),
    ]);
    if (pagesError) throw pagesError;
    if (actionsError) throw actionsError;
    const pageByKey = new Map((pages || []).map((page) => [page.key, page]));
    const actionByKey = new Map((actions || []).map((action) => [action.key, action]));

    const rows = [];
    for (const [pageKey, pageActions] of Object.entries(permissions)) {
      const page = pageByKey.get(pageKey);
      if (!page || !pageActions || typeof pageActions !== "object" || Array.isArray(pageActions)) continue;
      for (const [actionKey, allowed] of Object.entries(pageActions)) {
        const action = actionByKey.get(actionKey);
        if (!action || typeof allowed !== "boolean") continue;
        rows.push({
          role,
          page_id: page.id,
          action_id: action.id,
          allowed,
          updated_by: req.user.id,
          updated_at: new Date().toISOString(),
        });
      }
    }

    const { error: deleteError } = await supabase
      .from("role_permissions")
      .delete()
      .eq("role", role);
    if (deleteError) throw deleteError;
    if (rows.length) {
      const { error: insertError } = await supabase
        .from("role_permissions")
        .insert(rows);
      if (insertError) throw insertError;
    }
    return res.json({ success: true, message: "Role permissions updated successfully", role });
  } catch (error) {
    return res.status(500).json({ success: false, message: error.message || "Unable to update role permissions" });
  }
};
