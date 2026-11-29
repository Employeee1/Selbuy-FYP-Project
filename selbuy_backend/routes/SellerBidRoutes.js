const express = require("express");
const { protect, restrictTo, requirePermission } = require("../middleware/auth");
const bidController = require("../controllers/bidController");

const router = express.Router();
router.use(protect, restrictTo("seller"));
router.get("/", requirePermission("bidding", "view"), bidController.getBids);
router.get("/:id", requirePermission("bidding", "view"), bidController.getBid);
router.patch("/:id/status", requirePermission("bidding", "add"), bidController.updateBidStatus);

module.exports = router;
