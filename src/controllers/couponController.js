const Coupon = require("../models/Coupon");

const initialCoupons = [
  {
    id: "coup-001",
    code: "WELCOME10",
    discountType: "percentage",
    discountValue: 10,
    minBookingAmount: 10000,
    maxDiscount: 3000,
    usageLimit: 100,
    usedCount: 24,
    status: "active",
    description: "Welcome discount of 10% up to ₹3,000 on stays above ₹10,000",
  },
  {
    id: "coup-002",
    code: "ROYALGRAND",
    discountType: "flat",
    discountValue: 5000,
    minBookingAmount: 35000,
    maxDiscount: 5000,
    usageLimit: 50,
    usedCount: 8,
    status: "active",
    description: "Flat ₹5,000 luxury discount on premium bookings above ₹35,000",
  },
  {
    id: "coup-003",
    code: "MONSOON15",
    discountType: "percentage",
    discountValue: 15,
    minBookingAmount: 15000,
    maxDiscount: 4500,
    usageLimit: 75,
    usedCount: 12,
    status: "active",
    description: "Special seasonal 15% retreat offer on stays above ₹15,000",
  },
];

exports.getCoupons = async (req, res) => {
  try {
    const { validate, amount: amountStr } = req.query;

    if (validate) {
      const code = String(validate).trim().toUpperCase();
      const amount = parseFloat(amountStr || "0") || 0;

      let coupon = await Coupon.findOne({ code });
      if (!coupon) {
        const fallback = initialCoupons.find((c) => c.code === code);
        if (fallback) {
          coupon = await Coupon.create(fallback);
        }
      }

      if (!coupon) {
        return res.status(400).json({ valid: false, error: `Coupon '${code}' is invalid.` });
      }
      if (coupon.status !== "active") {
        return res.status(400).json({ valid: false, error: `Coupon '${code}' is no longer active.` });
      }
      if (coupon.validUntil && new Date(coupon.validUntil) < new Date()) {
        return res.status(400).json({ valid: false, error: `Coupon '${code}' has expired.` });
      }
      if (coupon.minBookingAmount && amount < coupon.minBookingAmount) {
        return res.status(400).json({
          valid: false,
          error: `Coupon '${code}' requires a minimum booking amount of ₹${coupon.minBookingAmount.toLocaleString("en-IN")}.`,
        });
      }
      if (coupon.usageLimit && coupon.usedCount >= coupon.usageLimit) {
        return res.status(400).json({ valid: false, error: `Coupon '${code}' usage limit has been reached.` });
      }

      let discountAmount = 0;
      if (coupon.discountType === "percentage") {
        discountAmount = (amount * coupon.discountValue) / 100;
        if (coupon.maxDiscount && coupon.maxDiscount > 0) {
          discountAmount = Math.min(discountAmount, coupon.maxDiscount);
        }
      } else {
        discountAmount = coupon.discountValue;
      }

      discountAmount = Math.min(discountAmount, amount);

      return res.json({
        valid: true,
        code: coupon.code,
        discountType: coupon.discountType,
        discountValue: coupon.discountValue,
        discountAmount: Math.round(discountAmount),
        message: `Coupon '${coupon.code}' applied successfully!`,
      });
    }

    let coupons = await Coupon.find({}).sort({ createdAt: -1 });
    if (coupons.length === 0) {
      await Coupon.insertMany(initialCoupons);
      coupons = await Coupon.find({}).sort({ createdAt: -1 });
    }

    res.json(coupons);
  } catch (error) {
    res.status(500).json({ error: error.message || "Failed to load coupons" });
  }
};

exports.createCoupon = async (req, res) => {
  try {
    const body = req.body;
    if (!body.code || !body.discountValue) {
      return res.status(400).json({ error: "Coupon code and discount value are required." });
    }

    const code = body.code.trim().toUpperCase();
    const existing = await Coupon.findOne({ code });
    if (existing) {
      return res.status(400).json({ error: `Coupon code '${code}' already exists.` });
    }

    const id = `coup-${Date.now()}`;
    const newCoupon = await Coupon.create({
      id,
      code,
      discountType: body.discountType || "percentage",
      discountValue: parseFloat(body.discountValue) || 10,
      minBookingAmount: parseFloat(body.minBookingAmount) || 0,
      maxDiscount: parseFloat(body.maxDiscount) || 0,
      usageLimit: parseInt(body.usageLimit, 10) || 100,
      usedCount: 0,
      status: body.status || "active",
      description: body.description || "",
      validUntil: body.validUntil || "",
    });

    res.status(201).json(newCoupon);
  } catch (error) {
    res.status(500).json({ error: error.message || "Failed to create coupon" });
  }
};

exports.updateCoupon = async (req, res) => {
  try {
    const { id: bodyId, ...updates } = req.body;
    const id = req.params.id || bodyId;

    if (!id) {
      return res.status(400).json({ error: "Coupon ID is required" });
    }

    const query = id.match(/^[0-9a-fA-F]{24}$/) ? { $or: [{ id }, { _id: id }] } : { id };
    const updated = await Coupon.findOneAndUpdate(query, { $set: updates }, { new: true });

    if (!updated) {
      return res.status(404).json({ error: "Coupon not found" });
    }

    res.json(updated);
  } catch (error) {
    res.status(500).json({ error: error.message || "Failed to update coupon" });
  }
};

exports.deleteCoupon = async (req, res) => {
  try {
    const id = req.params.id || req.query.id;

    if (!id) {
      return res.status(400).json({ error: "Coupon ID is required" });
    }

    const query = id.match(/^[0-9a-fA-F]{24}$/) ? { $or: [{ id }, { _id: id }] } : { id };
    const deleted = await Coupon.findOneAndDelete(query);
    if (!deleted) {
      return res.status(404).json({ error: "Coupon not found" });
    }

    res.json({ success: true, message: "Coupon deleted" });
  } catch (error) {
    res.status(500).json({ error: error.message || "Failed to delete coupon" });
  }
};
