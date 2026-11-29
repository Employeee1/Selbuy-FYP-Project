const express = require("express");
const buyerBids = require("../controllers/buyerBidController");
const { protect, restrictTo, requirePermission } = require("../middleware/auth");

const router = express.Router();
router.use(protect, restrictTo("buyer"));
router.get("/my", requirePermission("bidding", "view"), buyerBids.getMyBids);
router.post("/", requirePermission("bidding", "add"), buyerBids.placeBid);

module.exports = router;
