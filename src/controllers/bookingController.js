const Booking = require("../models/Booking");
const Customer = require("../models/Customer");
const Payment = require("../models/Payment");
const Room = require("../models/Room");
const Package = require("../models/Package");
const Coupon = require("../models/Coupon");

exports.getBookings = async (req, res) => {
  try {
    const { status, type, email, search } = req.query;
    const query = {};
    if (status && status !== "all") query.bookingStatus = status;
    if (type) query.type = type;
    if (email) {
      query["guestDetails.email"] = { $regex: new RegExp(`^${String(email).trim()}$`, "i") };
    }
    if (search) {
      const term = String(search).trim();
      query.$or = [
        { bookingNumber: { $regex: term, $options: "i" } },
        { "guestDetails.firstName": { $regex: term, $options: "i" } },
        { "guestDetails.lastName": { $regex: term, $options: "i" } },
        { "guestDetails.email": { $regex: term, $options: "i" } },
        { "guestDetails.phone": { $regex: term, $options: "i" } },
      ];
    }

    const bookings = await Booking.find(query).sort({ createdAt: -1 });
    res.json(bookings);
  } catch (error) {
    res.status(500).json({ error: error.message || "Failed to fetch bookings" });
  }
};

exports.getBookingById = async (req, res) => {
  try {
    const { id } = req.params;
    const booking = await Booking.findOne({ $or: [{ id }, { bookingNumber: id }] });
    if (!booking) return res.status(404).json({ error: "Booking not found" });

    res.json(booking);
  } catch (error) {
    res.status(500).json({ error: error.message || "Failed to fetch booking" });
  }
};

exports.createBooking = async (req, res) => {
  try {
    const body = req.body;

    // 1. Validate dates
    if (!body.checkIn || !body.checkOut) {
      return res.status(400).json({ error: "Check-in and Check-out dates are required." });
    }

    const checkInDate = new Date(body.checkIn);
    const checkOutDate = new Date(body.checkOut);
    const today = new Date();
    today.setHours(0, 0, 0, 0);

    if (isNaN(checkInDate.getTime()) || isNaN(checkOutDate.getTime())) {
      return res.status(400).json({ error: "Invalid date format. Please use YYYY-MM-DD." });
    }

    if (checkInDate < today) {
      return res.status(400).json({ error: "Check-in date cannot be in the past." });
    }

    if (checkOutDate <= checkInDate) {
      return res.status(400).json({ error: "Check-out date must be after check-in date." });
    }

    const nights = Math.max(
      1,
      Math.ceil((checkOutDate.getTime() - checkInDate.getTime()) / (1000 * 60 * 60 * 24))
    );
    const bookingType = body.type || (body.packageId ? "package" : "room");

    let resolvedName = body.roomName || body.packageName || "Resort Stay";
    let baseRate = 8500;
    let resolvedRoomId = body.roomId;

    // 2. Room Overbooking Check & Server-Side Rate Resolution
    if (bookingType === "room" && body.roomId) {
      const room = await Room.findOne({
        $or: [{ id: body.roomId }, { slug: body.roomId }],
      });

      if (room) {
        resolvedRoomId = room.id;
        resolvedName = room.name;
        baseRate = room.basePrice || 8500;

        const overlappingCount = await Booking.countDocuments({
          roomId: room.id,
          bookingStatus: { $nin: ["cancelled"] },
          $or: [
            {
              checkIn: { $lt: body.checkOut },
              checkOut: { $gt: body.checkIn },
            },
          ],
        });

        const totalInventory = room.inventory || room.totalRooms || 5;
        if (overlappingCount >= totalInventory) {
          return res.status(409).json({
            error: `Sorry, ${room.name} is fully booked for ${body.checkIn} to ${body.checkOut}. Please choose alternate dates or another room.`,
          });
        }
      }
    } else if (bookingType === "package" && body.packageId) {
      const pkg = await Package.findOne({
        $or: [{ id: body.packageId }, { slug: body.packageId }],
      });
      if (pkg) {
        resolvedName = pkg.name;
        baseRate = pkg.price || 32000;
      }
    }

    // 3. Server-side authoritative price calculation
    const rawSubtotal = bookingType === "package" ? baseRate : baseRate * nights;
    let discountAmount = 0;
    const couponCode = body.priceBreakdown?.couponCode?.trim().toUpperCase();

    if (couponCode) {
      const coupon = await Coupon.findOne({ code: couponCode, status: "active" });
      if (coupon) {
        const notExpired = !coupon.validUntil || new Date(coupon.validUntil) >= new Date();
        const meetsMin = !coupon.minBookingAmount || rawSubtotal >= coupon.minBookingAmount;
        const underLimit = !coupon.usageLimit || coupon.usedCount < coupon.usageLimit;
        if (notExpired && meetsMin && underLimit) {
          if (coupon.discountType === "percentage") {
            discountAmount = (rawSubtotal * coupon.discountValue) / 100;
            if (coupon.maxDiscount > 0) {
              discountAmount = Math.min(discountAmount, coupon.maxDiscount);
            }
          } else {
            discountAmount = coupon.discountValue;
          }
          discountAmount = Math.min(Math.round(discountAmount), rawSubtotal);
        }
      } else if (couponCode === "WELCOME10") {
        discountAmount = Math.min(rawSubtotal * 0.1, 3000);
      } else if (couponCode === "ROYALGRAND") {
        discountAmount = Math.min(5000, rawSubtotal * 0.2);
      }
    }

    const discountedSubtotal = Math.max(0, rawSubtotal - discountAmount);
    const taxRate = 18;
    const taxAmount = Math.round(discountedSubtotal * (taxRate / 100));
    const verifiedGrandTotal = discountedSubtotal + taxAmount;

    const verifiedPriceBreakdown = {
      basePrice: baseRate,
      nights,
      subtotal: rawSubtotal,
      discountAmount,
      couponCode: discountAmount > 0 ? couponCode : undefined,
      taxRate,
      taxAmount,
      total: verifiedGrandTotal,
    };

    // 4. Determine Payment & Booking Status
    const paymentMethod = body.paymentMethod || "pay_at_resort";
    const isOnlinePaid =
      body.paymentStatus === "paid" && Boolean(body.paymentId || body.gatewayPaymentId);
    const paymentStatus = isOnlinePaid ? "paid" : "pending";
    const bookingStatus = "confirmed";

    const bookingId = `book-${Date.now()}`;
    const bookingNumber = `RG-${Math.floor(100000 + Math.random() * 900000)}`;

    const newBooking = await Booking.create({
      id: bookingId,
      bookingNumber,
      type: bookingType,
      roomId: resolvedRoomId,
      roomName: bookingType === "room" ? resolvedName : undefined,
      packageId: body.packageId,
      packageName: bookingType === "package" ? resolvedName : undefined,
      checkIn: body.checkIn,
      checkOut: body.checkOut,
      nights,
      adults: body.adults || 1,
      children: body.children || 0,
      guestDetails: body.guestDetails,
      priceBreakdown: verifiedPriceBreakdown,
      paymentStatus,
      paymentMethod,
      bookingStatus,
      notes: body.notes || "Booked online via Royalgrandin Resort Website",
      timeline: [
        {
          timestamp: new Date().toISOString(),
          event: "Booking Created",
          description: `Booking #${bookingNumber} confirmed (${paymentStatus === "paid" ? "Paid" : "Pay at Resort"})`,
          actor: `${body.guestDetails?.firstName || "Guest"} ${body.guestDetails?.lastName || ""}`,
        },
      ],
    });

    // 5. Auto update or create Customer
    if (body.guestDetails?.email) {
      const existingCustomer = await Customer.findOne({ email: body.guestDetails.email });
      if (existingCustomer) {
        existingCustomer.totalBookings += 1;
        existingCustomer.totalSpend += verifiedGrandTotal;
        existingCustomer.lastBookingDate = new Date().toISOString();
        await existingCustomer.save();
      } else {
        await Customer.create({
          id: `cust-${Date.now()}`,
          firstName: body.guestDetails.firstName || "Guest",
          lastName: body.guestDetails.lastName || "User",
          email: body.guestDetails.email,
          phone: body.guestDetails.phone || "+91 98765 43210",
          address: body.guestDetails.address || "",
          city: body.guestDetails.city || "Visakhapatnam",
          country: body.guestDetails.country || "India",
          totalBookings: 1,
          totalSpend: verifiedGrandTotal,
          lastBookingDate: new Date().toISOString(),
          status: "active",
        });
      }
    }

    // 6. Auto create Payment record
    const paymentId = `PAY-${Math.floor(100000 + Math.random() * 900000)}`;
    const allowedMethods = ["upi", "card", "netbanking", "wallet", "bank_transfer"];
    const normalizedMethod = allowedMethods.includes(paymentMethod)
      ? paymentMethod
      : "bank_transfer";

    await Payment.create({
      id: `pay-${Date.now()}`,
      paymentId,
      bookingId,
      bookingNumber,
      customerId: body.guestDetails?.email || `cust-${Date.now()}`,
      customerName: `${body.guestDetails?.firstName || "Guest"} ${body.guestDetails?.lastName || "User"}`,
      amount: verifiedGrandTotal,
      currency: "INR",
      method: normalizedMethod,
      status: paymentStatus === "paid" ? "success" : "pending",
      gateway: paymentMethod === "pay_at_resort" ? "manual" : "razorpay",
      gatewayOrderId: body.gatewayOrderId || `ord_${bookingNumber}`,
      gatewayPaymentId:
        body.gatewayPaymentId || (paymentStatus === "paid" ? paymentId : undefined),
    });

    res.status(201).json(newBooking);
  } catch (error) {
    res.status(500).json({ error: error.message || "Failed to create booking" });
  }
};

exports.updateBooking = async (req, res) => {
  try {
    const { id } = req.params;
    const body = req.body;

    const booking = await Booking.findOne({ $or: [{ id }, { bookingNumber: id }] });
    if (!booking) return res.status(404).json({ error: "Booking not found" });

    if (body.bookingStatus && body.bookingStatus !== booking.bookingStatus) {
      booking.timeline.push({
        timestamp: new Date().toISOString(),
        event: "Status Changed",
        description: `Booking status updated from ${booking.bookingStatus} to ${body.bookingStatus}`,
        actor: "Admin",
      });
    }

    Object.assign(booking, body);
    await booking.save();

    res.json(booking);
  } catch (error) {
    res.status(500).json({ error: error.message || "Failed to update booking" });
  }
};

exports.deleteBooking = async (req, res) => {
  try {
    const { id } = req.params;
    const deletedBooking = await Booking.findOneAndDelete({
      $or: [{ id }, { bookingNumber: id }],
    });
    if (!deletedBooking) return res.status(404).json({ error: "Booking not found" });

    res.json({ success: true, message: "Booking deleted successfully" });
  } catch (error) {
    res.status(500).json({ error: error.message || "Failed to delete booking" });
  }
};
