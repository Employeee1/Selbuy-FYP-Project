const supabase = require("../config/supabase");

let closingAuctions = false;
let auctionRpcUnavailable = false;

async function closeExpiredAuctions() {
  if (closingAuctions || auctionRpcUnavailable) return;
  closingAuctions = true;
  try {
    const { error } = await supabase.rpc("close_expired_marketplace_auctions");
    if (error) {
      if (["PGRST202", "42883"].includes(error.code)) {
        auctionRpcUnavailable = true;
        console.warn(
          "[Auctions] Auction close RPC is unavailable; apply migration 004 and restart the backend."
        );
        return;
      }
      throw error;
    }
  } finally {
    closingAuctions = false;
  }
}

module.exports = { closeExpiredAuctions };
