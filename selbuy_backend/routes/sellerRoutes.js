const express = require("express");
const router = express.Router();
const { requireAuth } = require("../middleware/auth");

const {
  getProducts,
  getProduct,
  createProduct,
  updateProduct,
  deleteProduct,
  bulkDeleteProducts,
  updateProductStatus,
} = require("../controllers/productsController");

const {
  getOrders,
  getOrder,
  updateOrderStatus,
  createOrder,
} = require("../controllers/ordersController");

const {
  getBids,
  getBid,
  updateBidStatus,
  createBid,
  expireOldBids,
} = require("../controllers/bidsController");

// All seller routes require auth
router.use(requireAuth);

/* ---------- Products ---------- */
router.get("/products", getProducts);
router.get("/products/:id", getProduct);
router.post("/products", createProduct);
router.put("/products/:id", updateProduct);
router.delete("/products/:id", deleteProduct);
router.post("/products/bulk-delete", bulkDeleteProducts);
router.patch("/products/:id/status", updateProductStatus);

/* ---------- Orders ---------- */
router.get("/orders", getOrders);
router.get("/orders/:id", getOrder);
router.post("/orders", createOrder);
router.patch("/orders/:id/status", updateOrderStatus);

/* ---------- Bids ---------- */
router.get("/bids", getBids);
router.get("/bids/:id", getBid);
router.post("/bids", createBid);
router.patch("/bids/:id/status", updateBidStatus);
router.post("/bids/expire", expireOldBids);

module.exports = router;