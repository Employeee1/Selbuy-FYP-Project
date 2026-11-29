const supabase = require("../config/supabase");

exports.list = async (req, res) => {
  const userId = req.user?.id;
  const limit = Math.min(100, Math.max(1, Number(req.query.limit) || 30));
  try {
    const { data, error, count } = await supabase.from("notifications")
      .select("id,title,message,notification_type,related_order_id,is_read,created_at", { count: "exact" })
      .eq("user_id", userId).order("created_at", { ascending: false }).limit(limit);
    if (error) throw error;
    return res.json({ success: true, data: data || [], unread_count: (data || []).filter((item) => !item.is_read).length, total: count || 0 });
  } catch (error) {
    console.error("Notifications lookup failed:", error.message);
    return res.status(500).json({ success: false, message: "Unable to load notifications" });
  }
};

exports.markRead = async (req, res) => {
  try {
    const ids = Array.isArray(req.body?.ids) ? req.body.ids : [req.params.id];
    const markAll = req.path === "/read-all";
    let query = supabase.from("notifications").update({ is_read: true }).eq("user_id", req.user.id);
    if (!markAll) query = query.in("id", ids);
    const { error } = await query;
    if (error) throw error;
    return res.json({ success: true });
  } catch (error) {
    console.error("Notification update failed:", error.message);
    return res.status(500).json({ success: false, message: "Unable to update notifications" });
  }
};
