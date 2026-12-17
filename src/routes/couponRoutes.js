const express = require("express");
const router = express.Router();
const {
  getCoupons,
  createCoupon,
  updateCoupon,
  deleteCoupon,
} = require("../controllers/couponController");

router.route("/").get(getCoupons).post(createCoupon).put(updateCoupon).delete(deleteCoupon);
router.route("/:id").put(updateCoupon).delete(deleteCoupon);

module.exports = router;
