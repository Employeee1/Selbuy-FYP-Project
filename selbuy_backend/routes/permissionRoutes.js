const express = require("express");
const router = express.Router();
const permissionController = require("../controllers/permissionController");
const { protect, restrictTo } = require("../middleware/auth"); // apna auth middleware

router.get("/permissions/catalog", protect, restrictTo("admin"), permissionController.getCatalog);
router.get("/permissions/me", protect, permissionController.getMyPermissions);
router.get("/roles/:role/permissions", protect, restrictTo("admin"), permissionController.getRolePermissions);
router.put("/roles/:role/permissions", protect, restrictTo("admin"), permissionController.updateRolePermissions);
router.put("/:id/permissions", protect, restrictTo("admin"), permissionController.updatePermissions);
router.get("/:id/permissions", protect, restrictTo("admin"), permissionController.getPermissions);

module.exports = router;
