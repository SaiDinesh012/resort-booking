const express = require("express");
const router = express.Router();
const {
  getMedia,
  getMediaById,
  presignMediaUpload,
  createMedia,
  updateMedia,
  deleteMedia,
} = require("../controllers/mediaController");
const { requireAdmin } = require("../middleware/authMiddleware");

router.post("/presign", requireAdmin, presignMediaUpload);
router.route("/").get(getMedia).post(requireAdmin, createMedia);
router.route("/:id").get(getMediaById).put(requireAdmin, updateMedia).delete(requireAdmin, deleteMedia);

module.exports = router;
