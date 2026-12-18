const { BlogPost, Review, FAQ, Attraction, Experience } = require("../models/Content");
const Redirect = require("../models/Redirect");
const {
  generateUniqueSlug,
  createWithUniqueSlug,
  upsertAutoSlugRedirect,
  syncEntityRedirectState,
} = require("../utils/slug");
const { sanitizeRichText, sanitizePlainText } = require("../utils/sanitize");
const { getAdminFromRequest } = require("../middleware/authMiddleware");

exports.getContent = async (req, res) => {
  try {
    const { type, status, includeDrafts } = req.query;
    const contentType = type || "blog";
    const isAdmin = Boolean(getAdminFromRequest(req));
    const showAll = isAdmin && includeDrafts !== "false";

    if (contentType === "blog") {
      const query = {};
      if (status) query.status = status;
      else if (!showAll) query.status = "published";
      const posts = await BlogPost.find(query).sort({ createdAt: -1 });
      return res.json(posts);
    }

    if (contentType === "review") {
      const query = {};
      if (status) query.status = status;
      else if (!showAll) query.status = "published";
      const reviews = await Review.find(query).sort({ createdAt: -1 });
      return res.json(reviews);
    }

    if (contentType === "faq") {
      const query = {};
      if (status) query.status = status;
      else if (!showAll) query.status = "active";
      const faqs = await FAQ.find(query).sort({ order: 1 });
      return res.json(faqs);
    }

    if (contentType === "attraction") {
      const attractions = await Attraction.find({}).sort({ createdAt: -1 });
      return res.json(attractions);
    }

    if (contentType === "experience") {
      const query = {};
      if (status) query.status = status;
      else if (!showAll) query.status = "active";
      const experiences = await Experience.find(query).sort({ order: 1, createdAt: -1 });
      return res.json(experiences);
    }

    res.status(400).json({ error: "Invalid content type" });
  } catch (error) {
    res.status(500).json({ error: error.message || "Failed to fetch content" });
  }
};

exports.getContentById = async (req, res) => {
  try {
    const { id } = req.params;
    const { type } = req.query;
    const contentType = type || "blog";
    const isAdmin = Boolean(getAdminFromRequest(req));

    if (contentType === "blog") {
      const post = await BlogPost.findOne({ $or: [{ id }, { slug: id }, { previousSlugs: id }] });
      if (!post || (!isAdmin && post.status !== "published")) {
        return res.status(404).json({ error: "Blog post not found" });
      }
      return res.json(post);
    }

    if (contentType === "review") {
      const review = await Review.findOne({ id });
      if (!review) return res.status(404).json({ error: "Review not found" });
      return res.json(review);
    }

    if (contentType === "faq") {
      const faq = await FAQ.findOne({ id });
      if (!faq) return res.status(404).json({ error: "FAQ not found" });
      return res.json(faq);
    }

    if (contentType === "attraction") {
      const attraction = await Attraction.findOne({ id });
      if (!attraction) return res.status(404).json({ error: "Attraction not found" });
      return res.json(attraction);
    }

    if (contentType === "experience") {
      const exp = await Experience.findOne({ $or: [{ id }, { slug: id }, { previousSlugs: id }] });
      if (!exp || (!isAdmin && exp.status !== "active")) {
        return res.status(404).json({ error: "Experience not found" });
      }
      return res.json(exp);
    }

    res.status(400).json({ error: "Invalid content type" });
  } catch (error) {
    res.status(500).json({ error: error.message || "Failed to fetch content item" });
  }
};

exports.createContent = async (req, res) => {
  try {
    const { type } = req.query;
    const contentType = type || "blog";
    const body = { ...req.body };

    if (contentType === "blog") {
      const id = body.id || `blog-${Date.now()}`;
      const newPost = await createWithUniqueSlug(BlogPost, body.slug || body.title, (slug) => ({
        ...body,
        id,
        slug,
        title: sanitizePlainText(body.title),
        excerpt: sanitizePlainText(body.excerpt || ""),
        content: sanitizeRichText(body.content || ""),
        seoTitle: sanitizePlainText(body.seoTitle || ""),
        seoDescription: sanitizePlainText(body.seoDescription || ""),
        ogTitle: sanitizePlainText(body.ogTitle || ""),
        ogDescription: sanitizePlainText(body.ogDescription || ""),
        canonicalUrl: sanitizePlainText(body.canonicalUrl || ""),
      }));
      return res.status(201).json(newPost);
    }

    if (contentType === "review") {
      const id = body.id || `rev-${Date.now()}`;
      const newReview = await Review.create({
        ...body,
        id,
        customerName: sanitizePlainText(body.customerName),
        title: sanitizePlainText(body.title),
        body: sanitizePlainText(body.body),
      });
      return res.status(201).json(newReview);
    }

    if (contentType === "faq") {
      const id = body.id || `faq-${Date.now()}`;
      const newFAQ = await FAQ.create({
        ...body,
        id,
        question: sanitizePlainText(body.question),
        answer: sanitizeRichText(body.answer),
      });
      return res.status(201).json(newFAQ);
    }

    if (contentType === "attraction") {
      const id = body.id || `att-${Date.now()}`;
      const newAttraction = await Attraction.create({
        ...body,
        id,
        name: sanitizePlainText(body.name),
        description: sanitizeRichText(body.description),
      });
      return res.status(201).json(newAttraction);
    }

    if (contentType === "experience") {
      const id = body.id || `exp-${Date.now()}`;
      const newExperience = await createWithUniqueSlug(Experience, body.slug || body.title, (slug) => ({
        ...body,
        id,
        slug,
        title: sanitizePlainText(body.title),
        description: sanitizeRichText(body.description),
        seoTitle: sanitizePlainText(body.seoTitle || ""),
        seoDescription: sanitizePlainText(body.seoDescription || ""),
        ogTitle: sanitizePlainText(body.ogTitle || ""),
        ogDescription: sanitizePlainText(body.ogDescription || ""),
        canonicalUrl: sanitizePlainText(body.canonicalUrl || ""),
      }));
      return res.status(201).json(newExperience);
    }

    res.status(400).json({ error: "Invalid content type" });
  } catch (error) {
    res.status(500).json({ error: error.message || "Failed to create content item" });
  }
};

exports.updateContent = async (req, res) => {
  try {
    const { id } = req.params;
    const { type } = req.query;
    const contentType = type || "blog";
    const body = { ...req.body };

    if (contentType === "blog") {
      const existing = await BlogPost.findOne({ $or: [{ id }, { slug: id }] });
      if (!existing) return res.status(404).json({ error: "Blog post not found" });

      if (body.title) body.title = sanitizePlainText(body.title);
      if (body.excerpt !== undefined) body.excerpt = sanitizePlainText(body.excerpt);
      if (body.content !== undefined) body.content = sanitizeRichText(body.content);
      if (body.seoTitle !== undefined) body.seoTitle = sanitizePlainText(body.seoTitle);
      if (body.seoDescription !== undefined) body.seoDescription = sanitizePlainText(body.seoDescription);
      if (body.ogTitle !== undefined) body.ogTitle = sanitizePlainText(body.ogTitle);
      if (body.ogDescription !== undefined) body.ogDescription = sanitizePlainText(body.ogDescription);
      if (body.canonicalUrl !== undefined) body.canonicalUrl = sanitizePlainText(body.canonicalUrl);

      if (body.slug && body.slug.trim() && body.slug.trim() !== existing.slug) {
        const nextSlug = await generateUniqueSlug(BlogPost, body.slug.trim(), existing.id);
        if (nextSlug !== existing.slug) {
          const prevList = Array.isArray(existing.previousSlugs) ? [...existing.previousSlugs] : [];
          if (!prevList.includes(existing.slug)) prevList.push(existing.slug);
          body.slug = nextSlug;
          body.previousSlugs = prevList;

          await upsertAutoSlugRedirect(Redirect, `/blog/${existing.slug}`, `/blog/${nextSlug}`);
        } else {
          delete body.slug;
        }
      } else {
        delete body.slug;
      }

      const updated = await BlogPost.findOneAndUpdate({ id: existing.id }, { $set: body }, { new: true });
      await syncEntityRedirectState(Redirect, "/blog", updated.slug, updated.previousSlugs, {
        isPublished: updated.status === "published",
      });
      return res.json(updated);
    }

    if (contentType === "review") {
      if (body.title) body.title = sanitizePlainText(body.title);
      if (body.body) body.body = sanitizePlainText(body.body);
      if (body.reply !== undefined) body.reply = sanitizePlainText(body.reply);
      const updated = await Review.findOneAndUpdate({ id }, { $set: body }, { new: true });
      return res.json(updated);
    }

    if (contentType === "faq") {
      if (body.question) body.question = sanitizePlainText(body.question);
      if (body.answer !== undefined) body.answer = sanitizeRichText(body.answer);
      const updated = await FAQ.findOneAndUpdate({ id }, { $set: body }, { new: true });
      return res.json(updated);
    }

    if (contentType === "attraction") {
      if (body.name) body.name = sanitizePlainText(body.name);
      if (body.description !== undefined) body.description = sanitizeRichText(body.description);
      const updated = await Attraction.findOneAndUpdate({ id }, { $set: body }, { new: true });
      return res.json(updated);
    }

    if (contentType === "experience") {
      const existing = await Experience.findOne({ $or: [{ id }, { slug: id }] });
      if (!existing) return res.status(404).json({ error: "Experience not found" });

      if (body.title) body.title = sanitizePlainText(body.title);
      if (body.description !== undefined) body.description = sanitizeRichText(body.description);
      if (body.seoTitle !== undefined) body.seoTitle = sanitizePlainText(body.seoTitle);
      if (body.seoDescription !== undefined) body.seoDescription = sanitizePlainText(body.seoDescription);
      if (body.ogTitle !== undefined) body.ogTitle = sanitizePlainText(body.ogTitle);
      if (body.ogDescription !== undefined) body.ogDescription = sanitizePlainText(body.ogDescription);
      if (body.canonicalUrl !== undefined) body.canonicalUrl = sanitizePlainText(body.canonicalUrl);

      if (body.slug && body.slug.trim() && body.slug.trim() !== existing.slug) {
        const nextSlug = await generateUniqueSlug(Experience, body.slug.trim(), existing.id);
        if (existing.slug && nextSlug !== existing.slug) {
          const prevList = Array.isArray(existing.previousSlugs) ? [...existing.previousSlugs] : [];
          if (!prevList.includes(existing.slug)) prevList.push(existing.slug);
          body.previousSlugs = prevList;
          await upsertAutoSlugRedirect(Redirect, `/resort/${existing.slug}`, `/resort/${nextSlug}`);
        }
        body.slug = nextSlug;
      } else if (!existing.slug && (body.title || existing.title)) {
        body.slug = await generateUniqueSlug(Experience, body.title || existing.title, existing.id);
      } else {
        delete body.slug;
      }

      const updated = await Experience.findOneAndUpdate({ id: existing.id }, { $set: body }, { new: true });
      if (updated?.slug) {
        await syncEntityRedirectState(Redirect, "/resort", updated.slug, updated.previousSlugs, {
          isPublished: updated.status === "active",
        });
      }
      return res.json(updated);
    }

    res.status(400).json({ error: "Invalid content type" });
  } catch (error) {
    res.status(500).json({ error: error.message || "Failed to update content item" });
  }
};

exports.deleteContent = async (req, res) => {
  try {
    const { id } = req.params;
    const { type } = req.query;
    const contentType = type || "blog";

    if (contentType === "blog") {
      const deleted = await BlogPost.findOneAndDelete({ $or: [{ id }, { slug: id }] });
      if (deleted) {
        await syncEntityRedirectState(Redirect, "/blog", deleted.slug, deleted.previousSlugs, {
          isDeleted: true,
        });
      }
      return res.json({ success: true, message: "Blog post deleted" });
    }
    if (contentType === "review") {
      await Review.findOneAndDelete({ id });
      return res.json({ success: true, message: "Review deleted" });
    }
    if (contentType === "faq") {
      await FAQ.findOneAndDelete({ id });
      return res.json({ success: true, message: "FAQ deleted" });
    }
    if (contentType === "attraction") {
      await Attraction.findOneAndDelete({ id });
      return res.json({ success: true, message: "Attraction deleted" });
    }
    if (contentType === "experience") {
      const deleted = await Experience.findOneAndDelete({ $or: [{ id }, { slug: id }] });
      if (deleted?.slug) {
        await syncEntityRedirectState(Redirect, "/resort", deleted.slug, deleted.previousSlugs, {
          isDeleted: true,
        });
      }
      return res.json({ success: true, message: "Experience deleted" });
    }

    res.status(400).json({ error: "Invalid content type" });
  } catch (error) {
    res.status(500).json({ error: error.message || "Failed to delete content item" });
  }
};
