const SLUG_REGEX = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

function generateSlug(title, uniqueSuffix) {
  const base = String(title || "")
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");

  if (!base) {
    throw new Error("A valid title is required to generate a URL slug.");
  }

  return uniqueSuffix ? `${base}-${uniqueSuffix}` : base;
}

function isValidSlug(slug) {
  if (!slug || typeof slug !== "string") return false;
  return SLUG_REGEX.test(slug.trim()) && slug.trim().length <= 160;
}

function normalizeInternalRedirectPath(input, siteUrl = process.env.NEXT_PUBLIC_SITE_URL || "https://royalgrandin.com") {
  if (!input || typeof input !== "string") {
    throw new Error("Redirect path is required.");
  }

  let raw = input.trim();
  if (/[\r\n\0\\]/.test(raw)) {
    throw new Error("Invalid characters in redirect path.");
  }
  if (/^(javascript|data|vbscript):/i.test(raw)) {
    throw new Error("Unsafe redirect scheme rejected.");
  }

  // Strip same-origin domain if admin pasted full site URL
  const origin = String(siteUrl || "").replace(/\/+$/, "");
  if (origin && (raw.startsWith(`${origin}/`) || raw === origin)) {
    raw = raw.slice(origin.length) || "/";
  }

  // Block external URLs or protocol-relative redirects (open-redirect prevention)
  if (/^https?:\/\//i.test(raw) || raw.startsWith("//")) {
    throw new Error("External or protocol-relative redirect destinations are not permitted (internal paths only).");
  }

  const normalized = (raw.startsWith("/") ? raw : `/${raw}`).replace(/\/{2,}/g, "/");
  return normalized.length > 1 ? normalized.replace(/\/+$/, "") : normalized;
}

async function generateUniqueSlug(Model, titleOrSlug, excludeId = null) {
  const baseSlug = generateSlug(titleOrSlug);

  const queryFor = (candidate) => {
    const q = { slug: candidate };
    if (excludeId) {
      if (String(excludeId).match(/^[0-9a-fA-F]{24}$/)) {
        q._id = { $ne: excludeId };
      } else {
        q.id = { $ne: excludeId };
      }
    }
    return q;
  };

  const existing = await Model.findOne(queryFor(baseSlug)).lean();
  if (!existing) return baseSlug;

  let counter = 2;
  while (counter < 100) {
    const candidate = `${baseSlug}-${counter}`;
    const clash = await Model.findOne(queryFor(candidate)).lean();
    if (!clash) return candidate;
    counter += 1;
  }

  return `${baseSlug}-${Date.now().toString().slice(-6)}`;
}

async function createWithUniqueSlug(Model, titleOrSlug, buildDocFn) {
  let attempt = 0;
  let lastError = null;
  while (attempt < 5) {
    const suffixSeed = attempt === 0 ? titleOrSlug : `${titleOrSlug}-${attempt + 1}`;
    const slug = await generateUniqueSlug(Model, suffixSeed);
    try {
      const doc = buildDocFn(slug);
      return await Model.create(doc);
    } catch (err) {
      const isSlugDup =
        err &&
        err.code === 11000 &&
        (err.keyPattern?.slug || String(err.message || "").includes("slug"));
      if (isSlugDup) {
        attempt += 1;
        lastError = err;
        continue;
      }
      throw err;
    }
  }
  throw lastError || new Error("Failed to create record with a unique slug after retries.");
}

async function upsertAutoSlugRedirect(RedirectModel, oldPath, newPath) {
  const cleanOld = normalizeInternalRedirectPath(oldPath);
  const cleanNew = normalizeInternalRedirectPath(newPath);
  if (cleanOld === cleanNew) return null;

  // Flatten any existing redirect chain pointing to oldPath -> point directly to newPath
  await RedirectModel.updateMany(
    { toPath: cleanOld, fromPath: { $ne: cleanNew } },
    { $set: { toPath: cleanNew, isActive: true } }
  );

  // Prevent redirect loops if slug is reverted back to a previously redirected slug
  await RedirectModel.deleteMany({ fromPath: cleanNew });

  return RedirectModel.findOneAndUpdate(
    { fromPath: cleanOld },
    {
      id: `redir-auto-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      fromPath: cleanOld,
      toPath: cleanNew,
      statusCode: 301,
      isActive: true,
      source: "auto_slug",
    },
    { upsert: true, new: true }
  );
}

async function syncEntityRedirectState(
  RedirectModel,
  routePrefix,
  currentSlug,
  previousSlugs = [],
  { isPublished = true, isDeleted = false } = {}
) {
  const prefix = routePrefix.replace(/\/+$/, "");
  const allPaths = [currentSlug, ...(Array.isArray(previousSlugs) ? previousSlugs : [])]
    .filter(Boolean)
    .map((s) => `${prefix}/${s}`);

  if (allPaths.length === 0) return;

  if (isDeleted) {
    await RedirectModel.deleteMany({
      source: "auto_slug",
      $or: [{ fromPath: { $in: allPaths } }, { toPath: { $in: allPaths } }],
    });
    return;
  }

  await RedirectModel.updateMany(
    {
      source: "auto_slug",
      toPath: `${prefix}/${currentSlug}`,
    },
    { $set: { isActive: Boolean(isPublished) } }
  );
}

module.exports = {
  generateSlug,
  isValidSlug,
  normalizeInternalRedirectPath,
  generateUniqueSlug,
  createWithUniqueSlug,
  upsertAutoSlugRedirect,
  syncEntityRedirectState,
};
