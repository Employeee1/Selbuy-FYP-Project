const express = require("express");
const { protect, restrictTo, requirePermission } = require("../middleware/auth");
const {
  listSellerOrders,
  updateSellerOrderStatus,
  getSellerEarnings,
} = require("../controllers/sellerOrderController");

const router = express.Router();
router.use(protect, restrictTo("seller"));
router.get("/", requirePermission("orders", "view"), listSellerOrders);
router.get("/earnings", requirePermission("earnings", "view"), getSellerEarnings);
router.patch("/:id/status", requirePermission("orders", "edit"), updateSellerOrderStatus);

module.exports = router;
