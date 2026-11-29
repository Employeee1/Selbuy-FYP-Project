// D:\Selbuy\backend\services\ActivityService.js
const supabase = require("../config/supabase");
const { randomUUID } = require("crypto");

/**
 * Log an activity (search / click / view).
 * Prefers user_id, falls back to guest_id.
 */
async function logActivity({
  userId,
  guestId,
  type,
  query,
  productId,
  category,
  metadata,
  eventId = randomUUID(),
}) {
  if (!userId && !guestId) throw new Error("A user or guest identity is required");
  if (!type) throw new Error("An activity type is required");

  const row = {
    user_id: userId || null,
    guest_id: guestId || null,
    activity_type: type,
    query: query || null,
    product_id: productId || null,
    category: category || null,
    event_id: eventId,
    metadata: { ...(metadata || {}), event_id: eventId },
  };
  // A signed-in user's event must not also carry a guest id (it would be lost when the guest row is deleted).
  if (row.user_id) row.guest_id = null;

  let { error } = await supabase.from("user_activities").insert(row);
  if (error?.code === "42703" || error?.code === "PGRST204") {
    delete row.event_id;
    ({ error } = await supabase.from("user_activities").insert(row));
  }
  // 23503 = foreign key violation: a brand-new guest has no row in public.guests yet.
  if (error?.code === "23503" && row.guest_id && !row.user_id) {
    const { error: guestError } = await supabase
      .from("guests")
      .upsert({ id: row.guest_id, last_seen: new Date().toISOString() }, { onConflict: "id" });
    if (guestError) throw guestError;
    ({ error } = await supabase.from("user_activities").insert(row));
  }
  if (error?.code === "23505") return;
  if (error) throw error;
}

module.exports = { logActivity };