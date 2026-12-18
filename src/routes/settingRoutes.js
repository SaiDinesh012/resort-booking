const express = require("express");
const router = express.Router();
const { getSetting, updateSetting, uploadLogo } = require("../controllers/settingController");
const { requireAdmin } = require("../middleware/authMiddleware");

router.route("/").get(getSetting).post(requireAdmin, updateSetting);
router.route("/logo").post(requireAdmin, uploadLogo);

module.exports = router;
