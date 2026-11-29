/**
 * Feature flags.
 * Live bidding is planned for the 8th semester (proposal Gantt chart), so it is hidden by default.
 * To turn it back on, add  VITE_ENABLE_BIDDING=true  to selbuy_frontend/.env and restart `npm run dev`.
 */
export const BIDDING_ENABLED = String(import.meta.env.VITE_ENABLE_BIDDING ?? "false").toLowerCase() === "true";
