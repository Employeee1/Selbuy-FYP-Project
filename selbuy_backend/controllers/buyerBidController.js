const supabase = require("../config/supabase");
const recommendationService = require("../services/recommendationService");
const { logActivity } = require("../services/ActivityService");

function isBiddingSchemaUnavailable(error) {
  return ["PGRST202", "PGRST205", "42883", "42P01"].includes(error?.code);
}

function biddingUnavailable(res) {
  return res.status(503).json({
    success: false,
    message: "Live bidding is not installed yet. Apply backend/migrations/004_marketplace_checkout_and_seller_types.sql.",
  });
}

exports.getMyBids = async (req, res) => {
  try {
    const { data, error } = await supabase
      .from("bids")
      .select("*, product:products(id, title, images, price, is_auction, auction_end), bid_history(*)")
      .eq("bidder_id", req.user.id)
      .order("created_at", { ascending: false });
    if (error) throw error;
    return res.json({ success: true, bids: data || [], data: data || [] });
  } catch (error) {
    if (isBiddingSchemaUnavailable(error)) return biddingUnavailable(res);
    console.error("Buyer bid history failed:", error.message);
    return res.status(500).json({ success: false, message: "Unable to load your bids" });
  }
};

exports.placeBid = async (req, res) => {
  try {
    const productId = req.body?.product_id;
    const amount = Number(req.body?.bid_amount);
    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(String(productId || ""))) {
      return res.status(400).json({ success: false, message: "A valid auction product is required" });
    }
    if (!Number.isFinite(amount) || amount <= 0 || !Number.isInteger(amount)) {
      return res.status(400).json({ success: false, message: "Enter your bid as a whole amount in rupees" });
    }
    if (amount > 100_000_000) {
      return res.status(400).json({ success: false, message: "Bid amount is too large" });
    }

    const bidderName = req.user.name || req.user.email;
    const { data: bidId, error: bidError } = await supabase.rpc("place_marketplace_bid", {
      p_product_id: productId,
      p_bidder_id: req.user.id,
      p_bidder_name: bidderName,
      p_bidder_email: req.user.email,
      p_bid_amount: amount,
    });
    if (bidError) {
      if (isBiddingSchemaUnavailable(bidError)) return biddingUnavailable(res);
      const message = String(bidError.message || "Unable to place bid");
      const status = /own listing/i.test(message) ? 403 : /unavailable|ended|highest|starting price|individual seller/i.test(message) ? 409 : 400;
      return res.status(status).json({ success: false, message });
    }

    const { data: bid, error: lookupError } = await supabase
      .from("bids")
      .select("*")
      .eq("id", bidId)
      .single();
    if (lookupError) throw lookupError;
    try {
      await recommendationService.trackActivity({
        userId: req.user.id,
        productId,
        eventType: "bid",
      });
    } catch (activityError) {
      console.error("Bid activity could not be recorded:", activityError.message);
    }
    try {
      await logActivity({
        userId: req.user.id,
        type: "bid",
        productId,
        metadata: { bidId: bid.id, amount },
      });
    } catch (activityError) {
      console.error("Bid dashboard activity could not be recorded:", activityError.message);
    }
    return res.status(201).json({ success: true, data: bid });
  } catch (error) {
    if (isBiddingSchemaUnavailable(error)) return biddingUnavailable(res);
    console.error("Bid placement failed:", error.message);
    return res.status(500).json({ success: false, message: "Unable to place bid" });
  }
};
