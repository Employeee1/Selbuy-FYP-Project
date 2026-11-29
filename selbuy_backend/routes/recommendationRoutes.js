const express = require("express");
const router = express.Router();
const ctrl = require("../controllers/recommendationController");
const { optionalProtect } = require("../middleware/auth");

router.use(optionalProtect);
router.get("/health", ctrl.healthCheck);
router.get("/", ctrl.getRecommendations);
router.post("/", ctrl.getRecommendations);
router.get("/:userId", ctrl.getRecommendations);
router.post("/activity", ctrl.trackActivity);
router.post("/merge", ctrl.mergeAnonymous);

module.exports = router;