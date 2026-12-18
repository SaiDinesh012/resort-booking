const Room = require("../models/Room");
const Redirect = require("../models/Redirect");
const {
  generateUniqueSlug,
  createWithUniqueSlug,
  upsertAutoSlugRedirect,
  syncEntityRedirectState,
} = require("../utils/slug");
const { sanitizeRichText, sanitizePlainText } = require("../utils/sanitize");
const { getAdminFromRequest } = require("../middleware/authMiddleware");

// @desc    Get all rooms
// @route   GET /api/rooms
exports.getRooms = async (req, res) => {
  try {
    const { type, status, featured, includeDrafts } = req.query;
    const isAdmin = Boolean(getAdminFromRequest(req));
    const query = {};
    if (type) query.type = type;
    if (status) {
      query.status = status;
    } else if (!isAdmin || includeDrafts !== "true") {
      // Public responses exclude blocked rooms unless admin requests all
      if (!isAdmin) {
        query.status = { $ne: "blocked" };
      }
    }
    if (featured === "true") query.featured = true;

    const rooms = await Room.find(query).sort({ createdAt: -1 });
    res.json(rooms);
  } catch (error) {
    res.status(500).json({ error: error.message || "Failed to fetch rooms" });
  }
};

// @desc    Get room by ID or slug (or previousSlugs)
// @route   GET /api/rooms/:id
exports.getRoomById = async (req, res) => {
  try {
    const { id } = req.params;
    const isAdmin = Boolean(getAdminFromRequest(req));
    const room = await Room.findOne({
      $or: [{ id }, { slug: id }, { previousSlugs: id }],
    });

    if (!room) return res.status(404).json({ error: "Room not found" });
    if (!isAdmin && room.status === "blocked") {
      return res.status(404).json({ error: "Room not available" });
    }
    res.json(room);
  } catch (error) {
    res.status(500).json({ error: error.message || "Failed to fetch room" });
  }
};

// @desc    Create new room
// @route   POST /api/rooms
exports.createRoom = async (req, res) => {
  try {
    const body = { ...req.body };
    if (!body.name || body.basePrice === undefined) {
      return res.status(400).json({ error: "Name and Base Price are required." });
    }

    const id = body.id || `room-${Date.now()}`;
    const newRoom = await createWithUniqueSlug(Room, body.slug || body.name, (slug) => ({
      ...body,
      id,
      slug,
      name: sanitizePlainText(body.name),
      description: sanitizePlainText(body.description || ""),
      longDescription: sanitizeRichText(body.longDescription || ""),
      seoTitle: sanitizePlainText(body.seoTitle || ""),
      seoDescription: sanitizePlainText(body.seoDescription || ""),
      ogTitle: sanitizePlainText(body.ogTitle || ""),
      ogDescription: sanitizePlainText(body.ogDescription || ""),
      canonicalUrl: sanitizePlainText(body.canonicalUrl || ""),
      images: Array.isArray(body.images) ? body.images : [],
    }));

    res.status(201).json(newRoom);
  } catch (error) {
    res.status(500).json({ error: error.message || "Failed to create room" });
  }
};

// @desc    Update room (preserving published slugs & recording previousSlugs)
// @route   PUT /api/rooms/:id
exports.updateRoom = async (req, res) => {
  try {
    const { id } = req.params;
    const body = { ...req.body };

    const existing = await Room.findOne({
      $or: [{ id }, ...(id.match(/^[0-9a-fA-F]{24}$/) ? [{ _id: id }] : [])],
    });
    if (!existing) return res.status(404).json({ error: "Room not found" });

    if (body.name) body.name = sanitizePlainText(body.name);
    if (body.description !== undefined) body.description = sanitizePlainText(body.description);
    if (body.longDescription !== undefined) body.longDescription = sanitizeRichText(body.longDescription);
    if (body.seoTitle !== undefined) body.seoTitle = sanitizePlainText(body.seoTitle);
    if (body.seoDescription !== undefined) body.seoDescription = sanitizePlainText(body.seoDescription);
    if (body.ogTitle !== undefined) body.ogTitle = sanitizePlainText(body.ogTitle);
    if (body.ogDescription !== undefined) body.ogDescription = sanitizePlainText(body.ogDescription);
    if (body.canonicalUrl !== undefined) body.canonicalUrl = sanitizePlainText(body.canonicalUrl);

    // Handle explicit slug change while keeping redirect history (chain-free)
    if (body.slug && body.slug.trim() && body.slug.trim() !== existing.slug) {
      const nextSlug = await generateUniqueSlug(Room, body.slug.trim(), existing.id);
      if (nextSlug !== existing.slug) {
        const prevList = Array.isArray(existing.previousSlugs) ? [...existing.previousSlugs] : [];
        if (!prevList.includes(existing.slug)) prevList.push(existing.slug);
        body.slug = nextSlug;
        body.previousSlugs = prevList;

        await upsertAutoSlugRedirect(Redirect, `/rooms/${existing.slug}`, `/rooms/${nextSlug}`);
      } else {
        delete body.slug;
      }
    } else {
      delete body.slug;
    }

    const updatedRoom = await Room.findOneAndUpdate(
      { id: existing.id },
      { $set: body },
      { new: true }
    );

    await syncEntityRedirectState(Redirect, "/rooms", updatedRoom.slug, updatedRoom.previousSlugs, {
      isPublished: updatedRoom.status !== "blocked",
    });

    res.json(updatedRoom);
  } catch (error) {
    res.status(500).json({ error: error.message || "Failed to update room" });
  }
};

// @desc    Delete room
// @route   DELETE /api/rooms/:id
exports.deleteRoom = async (req, res) => {
  try {
    const { id } = req.params;
    const deletedRoom = await Room.findOneAndDelete({
      $or: [{ id }, ...(id.match(/^[0-9a-fA-F]{24}$/) ? [{ _id: id }] : [])],
    });
    if (!deletedRoom) return res.status(404).json({ error: "Room not found" });

    await syncEntityRedirectState(Redirect, "/rooms", deletedRoom.slug, deletedRoom.previousSlugs, {
      isDeleted: true,
    });

    res.json({ success: true, message: "Room deleted successfully" });
  } catch (error) {
    res.status(500).json({ error: error.message || "Failed to delete room" });
  }
};
