const express = require("express");
const router = express.Router();
const {
  getCoupons,
  createCoupon,
  updateCoupon,
  deleteCoupon,
} = require("../controllers/couponController");
const { requireAdmin } = require("../middleware/authMiddleware");

router
  .route("/")
  .get(getCoupons)
  .post(requireAdmin, createCoupon)
  .put(requireAdmin, updateCoupon)
  .delete(requireAdmin, deleteCoupon);
router.route("/:id").put(requireAdmin, updateCoupon).delete(requireAdmin, deleteCoupon);

module.exports = router;
