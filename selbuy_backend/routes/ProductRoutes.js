const express = require("express");
const router = express.Router();
const {
  createProduct,
  uploadProductImages,
  getAllProducts,
  getProductById,
  getSellerProducts,
  updateProduct,
  deleteProduct,
  updateSellerProductStatus,
  getCategories,
} = require("../controllers/ProductControllers");
const { getSearchSuggestions } = require("../controllers/searchSuggestController");
const { optionalProtect, protect, restrictTo, requirePermission } = require("../middleware/auth");
const { uploadProductImages: receiveProductImages } = require("../middleware/uploadMiddleware");

// Public
router.get("/", getAllProducts);
router.get("/categories", getCategories);
router.get("/suggest", getSearchSuggestions); // must stay above "/:id"
router.get("/seller/:seller_id", protect, restrictTo("seller", "admin"), requirePermission("products", "view"), getSellerProducts);
router.post("/images", protect, restrictTo("seller"), requirePermission("products", "add"), receiveProductImages, uploadProductImages);
router.get("/:id", optionalProtect, getProductById);

router.post("/", protect, restrictTo("seller"), requirePermission("products", "add"), createProduct);
router.put("/:id", protect, restrictTo("seller", "admin"), requirePermission("products", "edit"), updateProduct);
router.delete("/:id", protect, restrictTo("seller", "admin"), requirePermission("products", "delete"), deleteProduct);
router.patch("/:id/status", protect, restrictTo("seller"), requirePermission("products", "edit"), updateSellerProductStatus);

module.exports = router;
