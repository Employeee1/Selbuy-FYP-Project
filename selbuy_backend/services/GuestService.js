// D:\Selbuy\backend\services\GuestService.js
const supabase = require("../config/supabase");

async function mergeGuestCartWithoutRpc(guestId, userId) {
  const { data: guestItems, error: guestReadError } = await supabase
    .from("guest_cart")
    .select("id, product_id, qty")
    .eq("guest_id", guestId);
  if (guestReadError) throw guestReadError;

  const plans = [];
  for (const item of guestItems || []) {
    const { data: existing, error: existingError } = await supabase
      .from("cart")
      .select("id, qty")
      .eq("user_id", userId)
      .eq("product_id", item.product_id)
      .maybeSingle();
    if (existingError) throw existingError;

    const quantity = Number(item.qty);
    const totalQuantity = quantity + Number(existing?.qty || 0);
    if (!Number.isInteger(quantity) || quantity < 1 || totalQuantity > 99) {
      throw new Error("Guest cart quantities cannot be merged; review the cart and try again");
    }
    plans.push({ item, existing, totalQuantity });
  }

  let moved = 0;
  for (const { item, existing, totalQuantity } of plans) {
    const result = existing
      ? await supabase.from("cart").update({ qty: totalQuantity }).eq("id", existing.id)
      : await supabase.from("cart").insert({
          user_id: userId,
          product_id: item.product_id,
          qty: totalQuantity,
        });
    if (result.error) throw result.error;

    const { error: deleteError } = await supabase
      .from("guest_cart")
      .delete()
      .eq("id", item.id)
      .eq("guest_id", guestId);
    if (deleteError) throw deleteError;
    moved++;
  }
  return moved;
}

async function mergeGuestData(guestId, userId) {
  if (!guestId || !userId) return { moved: 0 };

  let moved = 0;
  const { data: movedCartRows, error: cartMergeError } = await supabase.rpc(
    "merge_guest_cart_into_user",
    { p_guest_id: guestId, p_user_id: userId }
  );
  if (cartMergeError) {
    if (cartMergeError.code !== "PGRST202" && cartMergeError.code !== "42703") {
      throw cartMergeError;
    }
    moved += await mergeGuestCartWithoutRpc(guestId, userId);
  } else {
    moved += Number(movedCartRows) || 0;
  }

  const { data: guestWish, error: wishlistReadError } = await supabase
    .from("guest_wishlist")
    .select("product_id")
    .eq("guest_id", guestId);
  if (wishlistReadError) throw wishlistReadError;

  for (const item of guestWish || []) {
    const { error } = await supabase
      .from("wishlist")
      .upsert(
        { user_id: userId, product_id: item.product_id },
        { onConflict: "user_id,product_id", ignoreDuplicates: true }
      );
    if (error) throw error;
    moved++;
  }

  const { error: wishlistDeleteError } = await supabase
    .from("guest_wishlist")
    .delete()
    .eq("guest_id", guestId);
  if (wishlistDeleteError) throw wishlistDeleteError;

  const { error: activityError } = await supabase
    .from("user_activities")
    .update({ user_id: userId, guest_id: null })
    .eq("guest_id", guestId)
    .is("user_id", null);
  if (activityError) throw activityError;

  const { error: viewsError } = await supabase
    .from("guest_views")
    .update({ user_id: userId, guest_id: null })
    .eq("guest_id", guestId)
    .is("user_id", null);
  if (viewsError) throw viewsError;

  const { error: guestDeleteError } = await supabase
    .from("guests")
    .delete()
    .eq("id", guestId);
  if (guestDeleteError) throw guestDeleteError;

  return { moved };
}

module.exports = { mergeGuestData };