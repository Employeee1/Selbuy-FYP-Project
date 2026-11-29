const express = require("express");
const controller = require("../controllers/siteSettingsController");

const router = express.Router();
router.get("/", controller.getPublicSettings);
router.get("/theme", controller.getTheme);

module.exports = router;
