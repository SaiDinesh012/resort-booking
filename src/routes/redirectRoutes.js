const express = require("express");
const router = express.Router();
const {
  getRedirects,
  createRedirect,
  updateRedirect,
  deleteRedirect,
} = require("../controllers/redirectController");
const { requireAdmin } = require("../middleware/authMiddleware");

router.route("/").get(getRedirects).post(requireAdmin, createRedirect);
router.route("/:id").put(requireAdmin, updateRedirect).delete(requireAdmin, deleteRedirect);

module.exports = router;
