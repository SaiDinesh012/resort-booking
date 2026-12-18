const Package = require("../models/Package");
const Redirect = require("../models/Redirect");
const {
  generateUniqueSlug,
  createWithUniqueSlug,
  upsertAutoSlugRedirect,
  syncEntityRedirectState,
} = require("../utils/slug");
const { sanitizeRichText, sanitizePlainText } = require("../utils/sanitize");
const { getAdminFromRequest } = require("../middleware/authMiddleware");

exports.getPackages = async (req, res) => {
  try {
    const { status, featured, includeDrafts } = req.query;
    const isAdmin = Boolean(getAdminFromRequest(req));
    const query = {};
    if (status) {
      query.status = status;
    } else if (!isAdmin || includeDrafts !== "true") {
      if (!isAdmin) {
        query.status = "active";
      }
    }
    if (featured === "true") query.featured = true;

    const packages = await Package.find(query).sort({ createdAt: -1 });
    res.json(packages);
  } catch (error) {
    res.status(500).json({ error: error.message || "Failed to fetch packages" });
  }
};

exports.getPackageById = async (req, res) => {
  try {
    const { id } = req.params;
    const isAdmin = Boolean(getAdminFromRequest(req));
    const pkg = await Package.findOne({
      $or: [{ id }, { slug: id }, { previousSlugs: id }],
    });

    if (!pkg) return res.status(404).json({ error: "Package not found" });
    if (!isAdmin && pkg.status !== "active") {
      return res.status(404).json({ error: "Package not active" });
    }
    res.json(pkg);
  } catch (error) {
    res.status(500).json({ error: error.message || "Failed to fetch package" });
  }
};

exports.createPackage = async (req, res) => {
  try {
    const body = { ...req.body };
    if (!body.name || body.price === undefined) {
      return res.status(400).json({ error: "Name and Price are required." });
    }

    const id = body.id || `pkg-${Date.now()}`;
    const newPackage = await createWithUniqueSlug(Package, body.slug || body.name, (slug) => ({
      ...body,
      id,
      slug,
      name: sanitizePlainText(body.name),
      tagline: sanitizePlainText(body.tagline || ""),
      description: sanitizePlainText(body.description || ""),
      longDescription: sanitizeRichText(body.longDescription || ""),
      seoTitle: sanitizePlainText(body.seoTitle || ""),
      seoDescription: sanitizePlainText(body.seoDescription || ""),
      ogTitle: sanitizePlainText(body.ogTitle || ""),
      ogDescription: sanitizePlainText(body.ogDescription || ""),
      canonicalUrl: sanitizePlainText(body.canonicalUrl || ""),
      images: Array.isArray(body.images) ? body.images : [],
    }));

    res.status(201).json(newPackage);
  } catch (error) {
    res.status(500).json({ error: error.message || "Failed to create package" });
  }
};

exports.updatePackage = async (req, res) => {
  try {
    const { id } = req.params;
    const body = { ...req.body };

    const existing = await Package.findOne({
      $or: [{ id }, ...(id.match(/^[0-9a-fA-F]{24}$/) ? [{ _id: id }] : [])],
    });
    if (!existing) return res.status(404).json({ error: "Package not found" });

    if (body.name) body.name = sanitizePlainText(body.name);
    if (body.tagline !== undefined) body.tagline = sanitizePlainText(body.tagline);
    if (body.description !== undefined) body.description = sanitizePlainText(body.description);
    if (body.longDescription !== undefined) body.longDescription = sanitizeRichText(body.longDescription);
    if (body.seoTitle !== undefined) body.seoTitle = sanitizePlainText(body.seoTitle);
    if (body.seoDescription !== undefined) body.seoDescription = sanitizePlainText(body.seoDescription);
    if (body.ogTitle !== undefined) body.ogTitle = sanitizePlainText(body.ogTitle);
    if (body.ogDescription !== undefined) body.ogDescription = sanitizePlainText(body.ogDescription);
    if (body.canonicalUrl !== undefined) body.canonicalUrl = sanitizePlainText(body.canonicalUrl);

    if (body.slug && body.slug.trim() && body.slug.trim() !== existing.slug) {
      const nextSlug = await generateUniqueSlug(Package, body.slug.trim(), existing.id);
      if (nextSlug !== existing.slug) {
        const prevList = Array.isArray(existing.previousSlugs) ? [...existing.previousSlugs] : [];
        if (!prevList.includes(existing.slug)) prevList.push(existing.slug);
        body.slug = nextSlug;
        body.previousSlugs = prevList;

        await upsertAutoSlugRedirect(Redirect, `/packages/${existing.slug}`, `/packages/${nextSlug}`);
      } else {
        delete body.slug;
      }
    } else {
      delete body.slug;
    }

    const updatedPackage = await Package.findOneAndUpdate(
      { id: existing.id },
      { $set: body },
      { new: true }
    );

    await syncEntityRedirectState(
      Redirect,
      "/packages",
      updatedPackage.slug,
      updatedPackage.previousSlugs,
      { isPublished: updatedPackage.status === "active" }
    );

    res.json(updatedPackage);
  } catch (error) {
    res.status(500).json({ error: error.message || "Failed to update package" });
  }
};

exports.deletePackage = async (req, res) => {
  try {
    const { id } = req.params;
    const deletedPackage = await Package.findOneAndDelete({
      $or: [{ id }, ...(id.match(/^[0-9a-fA-F]{24}$/) ? [{ _id: id }] : [])],
    });
    if (!deletedPackage) return res.status(404).json({ error: "Package not found" });

    await syncEntityRedirectState(
      Redirect,
      "/packages",
      deletedPackage.slug,
      deletedPackage.previousSlugs,
      { isDeleted: true }
    );

    res.json({ success: true, message: "Package deleted successfully" });
  } catch (error) {
    res.status(500).json({ error: error.message || "Failed to delete package" });
  }
};
