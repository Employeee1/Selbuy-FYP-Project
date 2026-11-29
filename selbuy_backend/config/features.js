/**
 * Feature flags.
 * Live bidding is planned for the 8th semester, so auction listings are hidden by default.
 * To turn it back on, add  ENABLE_BIDDING=true  to selbuy_backend/.env and restart the backend.
 */
const BIDDING_ENABLED = String(process.env.ENABLE_BIDDING || "false").toLowerCase() === "true";

module.exports = { BIDDING_ENABLED };
