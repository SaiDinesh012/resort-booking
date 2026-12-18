const express = require("express");
const router = express.Router();
const { getContent, getContentById, createContent, updateContent, deleteContent } = require("../controllers/contentController");
const { requireAdmin } = require("../middleware/authMiddleware");

router.route("/").get(getContent).post(requireAdmin, createContent);
router.route("/:id").get(getContentById).put(requireAdmin, updateContent).delete(requireAdmin, deleteContent);

module.exports = router;
