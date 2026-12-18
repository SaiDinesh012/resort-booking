const express = require("express");
const router = express.Router();
const {
  getLegalPages,
  getLegalPageBySlug,
  updateLegalPage,
  createLegalPage,
  deleteLegalPage,
} = require("../controllers/legalController");
const { requireAdmin } = require("../middleware/authMiddleware");

router.route("/").get(getLegalPages).post(requireAdmin, createLegalPage);
router.route("/:slug").get(getLegalPageBySlug).put(requireAdmin, updateLegalPage).delete(requireAdmin, deleteLegalPage);

module.exports = router;
