const express = require("express");
const { protect } = require("../middleware/auth");
const controller = require("../controllers/notificationController");

const router = express.Router();
router.use(protect);
router.get("/", controller.list);
router.patch("/read-all", controller.markRead);
router.patch("/:id/read", controller.markRead);
router.patch("/read", controller.markRead);

module.exports = router;
