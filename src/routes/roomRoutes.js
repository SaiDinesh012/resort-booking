const express = require("express");
const router = express.Router();
const { getRooms, getRoomById, createRoom, updateRoom, deleteRoom } = require("../controllers/roomController");
const { requireAdmin } = require("../middleware/authMiddleware");

router.route("/").get(getRooms).post(requireAdmin, createRoom);
router.route("/:id").get(getRoomById).put(requireAdmin, updateRoom).delete(requireAdmin, deleteRoom);

module.exports = router;
