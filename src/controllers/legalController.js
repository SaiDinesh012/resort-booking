const LegalPage = require("../models/LegalPage");
const Redirect = require("../models/Redirect");
const { sanitizeRichText, sanitizePlainText } = require("../utils/sanitize");
const {
  generateUniqueSlug,
  createWithUniqueSlug,
  upsertAutoSlugRedirect,
  syncEntityRedirectState,
} = require("../utils/slug");
const { getAdminFromRequest } = require("../middleware/authMiddleware");

const defaultPolicies = [
  {
    slug: "privacy-policy",
    title: "Privacy Policy",
    subtitle: "How Royalgrandin Resort protects and respects your personal privacy",
    lastUpdated: "October 2026",
    status: "published",
    order: 1,
    content: "<h2>1. Introduction</h2><p>At Royalgrandin Resort (Maredumilli, Andhra Pradesh), we hold the privacy and trust of our guests in the highest regard.</p>",
  },
  {
    slug: "terms-and-conditions",
    title: "Terms & Conditions",
    subtitle: "General terms of residency, booking guidelines, and resort policies",
    lastUpdated: "October 2026",
    status: "published",
    order: 2,
    content: "<h2>1. Booking &amp; Reservation Policy</h2><p>All bookings are confirmed upon receipt of valid advance payment.</p>",
  },
  {
    slug: "cancellation-policy",
    title: "Cancellation & Refund Policy",
    subtitle: "Fair terms for reservation cancellations, date modifications, and refunds",
    lastUpdated: "October 2026",
    status: "published",
    order: 3,
    content: "<h2>1. Standard Cancellation Timeline</h2><p>Full refund if cancelled 7+ days prior to check-in.</p>",
  },
];

exports.getLegalPages = async (req, res) => {
  try {
    const { status } = req.query;
    const isAdmin = Boolean(getAdminFromRequest(req));
    const query = {};
    if (status && status !== "all") {
      query.status = status;
    } else if (!isAdmin) {
      query.status = "published";
    }

    let pages = await LegalPage.find(query).sort({ order: 1 });
    if (pages.length === 0 && Object.keys(query).length === 0) {
      await LegalPage.insertMany(defaultPolicies);
      pages = await LegalPage.find({}).sort({ order: 1 });
    }
    res.json(pages);
  } catch (error) {
    res.status(500).json({ error: error.message || "Failed to fetch legal pages" });
  }
};

exports.getLegalPageBySlug = async (req, res) => {
  try {
    const { slug } = req.params;
    const isAdmin = Boolean(getAdminFromRequest(req));
    let page = await LegalPage.findOne({ $or: [{ slug }, { previousSlugs: slug }] });
    if (!page) {
      const fallback = defaultPolicies.find((p) => p.slug === slug);
      if (fallback) {
        page = await LegalPage.create(fallback);
      }
    }
    if (!page || (!isAdmin && page.status !== "published")) {
      return res.status(404).json({ error: "Legal page not found" });
    }
    res.json(page);
  } catch (error) {
    res.status(500).json({ error: error.message || "Failed to fetch legal page" });
  }
};

exports.updateLegalPage = async (req, res) => {
  try {
    const { slug } = req.params;
    const body = { ...req.body };
    if (body.title) body.title = sanitizePlainText(body.title);
    if (body.subtitle !== undefined) body.subtitle = sanitizePlainText(body.subtitle);
    if (body.content !== undefined) body.content = sanitizeRichText(body.content);
    if (body.seoTitle !== undefined) body.seoTitle = sanitizePlainText(body.seoTitle);
    if (body.seoDescription !== undefined) body.seoDescription = sanitizePlainText(body.seoDescription);
    if (body.ogTitle !== undefined) body.ogTitle = sanitizePlainText(body.ogTitle);
    if (body.ogDescription !== undefined) body.ogDescription = sanitizePlainText(body.ogDescription);
    if (body.canonicalUrl !== undefined) body.canonicalUrl = sanitizePlainText(body.canonicalUrl);

    const existing = await LegalPage.findOne({ $or: [{ slug }, { previousSlugs: slug }] });
    if (!existing) {
      const created = await createWithUniqueSlug(LegalPage, body.slug || slug || body.title, (newSlug) => ({
        ...body,
        slug: newSlug,
      }));
      return res.json({ success: true, message: "Legal page created", page: created });
    }

    if (body.slug && body.slug.trim() && body.slug.trim() !== existing.slug) {
      const nextSlug = await generateUniqueSlug(LegalPage, body.slug.trim(), existing._id);
      if (nextSlug !== existing.slug) {
        const prevList = Array.isArray(existing.previousSlugs) ? [...existing.previousSlugs] : [];
        if (!prevList.includes(existing.slug)) prevList.push(existing.slug);
        body.slug = nextSlug;
        body.previousSlugs = prevList;
        await upsertAutoSlugRedirect(Redirect, `/legal/${existing.slug}`, `/legal/${nextSlug}`);
      } else {
        delete body.slug;
      }
    } else {
      delete body.slug;
    }

    const page = await LegalPage.findOneAndUpdate(
      { _id: existing._id },
      { $set: body },
      { new: true }
    );

    await syncEntityRedirectState(Redirect, "/legal", page.slug, page.previousSlugs, {
      isPublished: page.status !== "draft",
    });

    res.json({ success: true, message: "Legal page updated", page });
  } catch (error) {
    res.status(500).json({ error: error.message || "Failed to update legal page" });
  }
};

exports.createLegalPage = async (req, res) => {
  try {
    const body = { ...req.body };
    if (!body.title || !body.content) {
      return res.status(400).json({ error: "Title and content are required." });
    }
    const page = await createWithUniqueSlug(LegalPage, body.slug || body.title, (slug) => ({
      ...body,
      slug,
      title: sanitizePlainText(body.title),
      subtitle: sanitizePlainText(body.subtitle || ""),
      content: sanitizeRichText(body.content),
      seoTitle: sanitizePlainText(body.seoTitle || ""),
      seoDescription: sanitizePlainText(body.seoDescription || ""),
      ogTitle: sanitizePlainText(body.ogTitle || ""),
      ogDescription: sanitizePlainText(body.ogDescription || ""),
      canonicalUrl: sanitizePlainText(body.canonicalUrl || ""),
    }));
    res.status(201).json(page);
  } catch (error) {
    res.status(500).json({ error: error.message || "Failed to create legal page" });
  }
};

exports.deleteLegalPage = async (req, res) => {
  try {
    const { slug } = req.params;
    const deleted = await LegalPage.findOneAndDelete({ slug });
    if (deleted) {
      await syncEntityRedirectState(Redirect, "/legal", deleted.slug, deleted.previousSlugs, {
        isDeleted: true,
      });
    }
    res.json({ success: true, message: "Legal page deleted" });
  } catch (error) {
    res.status(500).json({ error: error.message || "Failed to delete legal page" });
  }
};
