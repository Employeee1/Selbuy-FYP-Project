const supabase = require("../config/supabase");

function sendBiddingUnavailable(res, error) {
  if (!["PGRST202", "PGRST205", "42883", "42P01"].includes(error?.code)) {
    return false;
  }
  res.status(503).json({
    success: false,
    message: "Live bidding is not installed yet. Apply backend/migrations/004_marketplace_checkout_and_seller_types.sql.",
  });
  return true;
}

const VALID_TRANSITIONS = {
  "New Bids": ["Reviewing", "Rejected"],
  Reviewing: ["Accepted", "Rejected"],
  Accepted: [],
  Rejected: [],
  Expired: [],
};

/* ============================================================
   GET /api/seller/bids
   ============================================================ */
async function getBids(req, res) {
  try {
    const sellerId = req.user.id;
    const { search, status, minBid, maxBid, page = 1, limit = 100 } = req.query;

    let query = supabase
      .from("bids")
      .select(`*, bid_history (*)`, { count: "exact" })
      .eq("seller_id", sellerId)
      .order("created_at", { ascending: false });

    if (status) query = query.eq("status", status);
    if (minBid) query = query.gte("bid_amount", Number(minBid));
    if (maxBid) query = query.lte("bid_amount", Number(maxBid));
    if (search) {
      const safeSearch = String(search).trim().slice(0, 80).replace(/[%_,()]/g, "");
      if (safeSearch) query = query.or(
        `product_name.ilike.%${safeSearch}%,bidder_name.ilike.%${safeSearch}%`
      );
    }

    const from = (Number(page) - 1) * Number(limit);
    const to = from + Number(limit) - 1;
    query = query.range(from, to);

    const { data, error, count } = await query;
    if (error) throw error;

    // Normalize for frontend
    const highestByProduct = new Map();
    for (const row of data || []) {
      if (!["New Bids", "Reviewing", "Accepted"].includes(row.status)) continue;
      const current = highestByProduct.get(String(row.product_id)) || 0;
      highestByProduct.set(String(row.product_id), Math.max(current, Number(row.bid_amount) || 0));
    }
    const bids = (data || []).map((b) => ({
      id: b.id,
      bidNumber: b.bid_number || `BID-${String(b.id).slice(0, 8).toUpperCase()}`,
      productId: b.product_id,
      productName: b.product_name,
      productImage: b.product_image,
      askingPrice: Number(b.asking_price),
      bidAmount: Number(b.bid_amount),
      highestBid: highestByProduct.get(String(b.product_id)) || Number(b.asking_price),
      bidderId: b.bidder_id,
      bidderName: b.bidder_name,
      bidderEmail: b.bidder_email,
      status: b.status,
      bidDate: b.created_at,
      auctionEnd: b.auction_end,
      remainingTime: getRemainingTime(b.auction_end),
      previousBids: (b.bid_history || [])
        .sort((a, c) => Number(c.amount) - Number(a.amount))
        .map((h) => ({
          amount: Number(h.amount),
          bidder: h.bidder_name,
          date: h.created_at,
        })),
      notes: b.notes,
    }));

    res.json({ success: true, data: bids, total: count || 0 });
  } catch (err) {
    if (sendBiddingUnavailable(res, err)) return;
    console.error("getBids:", err);
    res.status(500).json({ success: false, message: err.message });
  }
}

function getRemainingTime(endIso) {
  const end = new Date(endIso).getTime();
  const now = Date.now();
  if (end <= now) return "Expired";
  const diff = end - now;
  const days = Math.floor(diff / (1000 * 60 * 60 * 24));
  const hours = Math.floor((diff % (1000 * 60 * 60 * 24)) / (1000 * 60 * 60));
  if (days > 0) return `${days}d ${hours}h left`;
  const mins = Math.floor((diff % (1000 * 60 * 60)) / (1000 * 60));
  return `${hours}h ${mins}m left`;
}

/* ============================================================
   GET /api/seller/bids/:id
   ============================================================ */
async function getBid(req, res) {
  try {
    const { data, error } = await supabase
      .from("bids")
      .select(`*, bid_history (*)`)
      .eq("id", req.params.id)
      .eq("seller_id", req.user.id)
      .single();

    if (sendBiddingUnavailable(res, error)) return;
    if (error || !data) {
      return res.status(404).json({ success: false, message: "Bid not found" });
    }

    res.json({ success: true, data });
  } catch (err) {
    if (sendBiddingUnavailable(res, err)) return;
    res.status(500).json({ success: false, message: err.message });
  }
}

/* ============================================================
   PATCH /api/seller/bids/:id/status
   Body: { status, note? }
   ============================================================ */
async function updateBidStatus(req, res) {
  try {
    const { status } = req.body;
    const bidId = req.params.id;
    const sellerId = req.user.id;

    const valid = ["New Bids", "Reviewing", "Accepted", "Rejected", "Expired"];
    if (!valid.includes(status)) {
      return res.status(400).json({ success: false, message: "Invalid status" });
    }

    // Current status
    const { data: bid, error: fetchErr } = await supabase
      .from("bids")
      .select("status")
      .eq("id", bidId)
      .eq("seller_id", sellerId)
      .single();

    if (sendBiddingUnavailable(res, fetchErr)) return;
    if (fetchErr || !bid) {
      return res.status(404).json({ success: false, message: "Bid not found" });
    }

    const allowed = VALID_TRANSITIONS[bid.status] || [];
    if (!allowed.includes(status)) {
      return res.status(400).json({
        success: false,
        message: `Cannot move from ${bid.status} to ${status}`,
      });
    }

    const { data: updated, error: updateErr } = await supabase
      .from("bids")
      .update({ status })
      .eq("id", bidId)
      .eq("seller_id", sellerId)
      .select()
      .single();

    if (updateErr) throw updateErr;

    res.json({
      success: true,
      data: updated,
      message: `Bid marked as ${status}`,
    });
  } catch (err) {
    if (sendBiddingUnavailable(res, err)) return;
    console.error("updateBidStatus:", err);
    res.status(500).json({ success: false, message: err.message });
  }
}

/* ============================================================
   POST /api/seller/bids  (usually created by buyer placing bid)
   ============================================================ */
async function createBid(req, res) {
  try {
    const sellerId = req.user.id; // in real flow this comes from product.seller_id
    const {
      product_id,
      product_name,
      product_image,
      asking_price,
      bid_amount,
      highest_bid,
      bidder_id,
      bidder_name,
      bidder_email,
      auction_end,
      notes,
    } = req.body;

    if (!product_name || !bid_amount || !bidder_name || !auction_end) {
      return res.status(400).json({
        success: false,
        message: "product_name, bid_amount, bidder_name, auction_end required",
      });
    }

    const { data, error } = await supabase
      .from("bids")
      .insert({
        seller_id: sellerId,
        product_id: product_id || null,
        product_name,
        product_image: product_image || "",
        asking_price: Number(asking_price) || 0,
        bid_amount: Number(bid_amount),
        highest_bid: Number(highest_bid) || Number(bid_amount),
        bidder_id: bidder_id || null,
        bidder_name,
        bidder_email: bidder_email || "",
        status: "New Bids",
        auction_end,
        notes: notes || "",
      })
      .select()
      .single();

    if (error) throw error;

    // Add to history
    await supabase.from("bid_history").insert({
      bid_id: data.id,
      amount: Number(bid_amount),
      bidder_name,
      bidder_id: bidder_id || null,
    });

    res.status(201).json({ success: true, data, message: "Bid created" });
  } catch (err) {
    if (sendBiddingUnavailable(res, err)) return;
    console.error("createBid:", err);
    res.status(500).json({ success: false, message: err.message });
  }
}

/* ============================================================
   Auto-expire bids (can be called by cron or on list)
   ============================================================ */
async function expireOldBids(req, res) {
  try {
    const now = new Date().toISOString();

    const { data, error } = await supabase
      .from("bids")
      .update({ status: "Expired" })
      .eq("seller_id", req.user.id)
      .in("status", ["New Bids", "Reviewing"])
      .lt("auction_end", now)
      .select();

    if (error) throw error;

    res.json({
      success: true,
      message: `${data?.length || 0} bid(s) expired`,
      data,
    });
  } catch (err) {
    if (sendBiddingUnavailable(res, err)) return;
    res.status(500).json({ success: false, message: err.message });
  }
}

module.exports = {
  getBids,
  getBid,
  updateBidStatus,
  createBid,
  expireOldBids,
  VALID_TRANSITIONS,
};
