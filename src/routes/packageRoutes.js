const express = require("express");
const router = express.Router();
const { getPackages, getPackageById, createPackage, updatePackage, deletePackage } = require("../controllers/packageController");
const { requireAdmin } = require("../middleware/authMiddleware");

router.route("/").get(getPackages).post(requireAdmin, createPackage);
router.route("/:id").get(getPackageById).put(requireAdmin, updatePackage).delete(requireAdmin, deletePackage);

module.exports = router;
