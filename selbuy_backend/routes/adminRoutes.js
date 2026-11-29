const express = require("express");
const controller = require("../controllers/adminController");
const { protect, restrictTo, requirePermission } = require("../middleware/auth");
const siteSettingsController = require("../controllers/siteSettingsController");
const { uploadSiteAsset } = require("../middleware/uploadMiddleware");

const router = express.Router();
router.use(protect);
// Admin workspace: only admins and staff. Buyers and sellers also hold "dashboard"/"orders"/"products"
// permissions for their OWN pages, so a permission check alone would let them read platform data.
router.use(restrictTo("admin", "staff"));

router.get("/dashboard", requirePermission("dashboard", "view"), controller.dashboard);
router.get("/products", requirePermission("products", "view"), controller.products);
router.patch("/products/:id", requirePermission("products", "edit"), controller.updateProduct);
router.patch("/products/:id/status", requirePermission("products", "approve"), controller.updateProductStatus);
router.delete("/products/:id", requirePermission("products", "delete"), controller.deleteProduct);
router.get("/categories", requirePermission("products", "view"), controller.categories);
router.get("/orders/pending", (req, res, next) => {
  req.query.status = "pending";
  next();
}, requirePermission("orders", "view"), controller.orders);
router.get("/orders", requirePermission("orders", "view"), controller.orders);
router.patch("/orders/:id/status", requirePermission("orders", "edit"), controller.updateOrderStatus);
router.get("/bids", requirePermission("bidding", "view"), controller.bids);
router.patch("/bids/:id/status", requirePermission("bidding", "edit"), controller.updateBidStatus);
router.get("/payments", requirePermission("payments", "view"), controller.payments);
router.get("/analytics", requirePermission("analytics", "view"), controller.analytics);
router.get("/reports", requirePermission("reports", "view"), controller.reports);
router.get("/notifications", requirePermission("notifications", "view"), controller.notifications);
router.post("/notifications", requirePermission("notifications", "manage"), controller.createNotification);
router.delete("/notifications/:id", requirePermission("notifications", "manage"), controller.deleteNotification);
router.get("/settings", requirePermission("site_settings", "view"), controller.settings);
router.put("/settings/:key", requirePermission("site_settings", "edit"), controller.updateSetting);
router.delete("/settings/:key", requirePermission("site_settings", "edit"), controller.deleteSetting);
router.put("/site-settings", requirePermission("site_settings", "edit"), siteSettingsController.saveSiteSettings);
router.post("/site-settings/assets", requirePermission("site_settings", "edit"), uploadSiteAsset, siteSettingsController.uploadSiteAsset);

module.exports = router;
