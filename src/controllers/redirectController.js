const Redirect = require("../models/Redirect");
const { normalizeInternalRedirectPath } = require("../utils/slug");

async function resolveFinalTargetAndCheckLoop(fromPath, toPath) {
  let finalTarget = toPath;
  const visited = new Set([fromPath]);
  for (let i = 0; i < 10; i++) {
    if (visited.has(finalTarget)) {
      throw new Error("Redirect loop detected (destination resolves back to source path).");
    }
    visited.add(finalTarget);
    const nextRule = await Redirect.findOne({ fromPath: finalTarget, isActive: true }).lean();
    if (!nextRule || !nextRule.toPath) break;
    finalTarget = nextRule.toPath;
  }
  return finalTarget;
}

exports.getRedirects = async (req, res) => {
  try {
    const { activeOnly } = req.query;
    const query = activeOnly === "true" ? { isActive: true } : {};
    const rules = await Redirect.find(query).sort({ createdAt: -1 });
    res.json(rules);
  } catch (error) {
    res.status(500).json({ error: error.message || "Failed to fetch redirects" });
  }
};

exports.createRedirect = async (req, res) => {
  try {
    const { fromPath, toPath, statusCode = 301, isActive = true, notes = "" } = req.body || {};
    if (!fromPath || !toPath) {
      return res.status(400).json({ error: "Both fromPath and toPath are required." });
    }

    let cleanFrom;
    let cleanTo;
    try {
      cleanFrom = normalizeInternalRedirectPath(fromPath);
      cleanTo = normalizeInternalRedirectPath(toPath);
    } catch (err) {
      return res.status(400).json({ error: err.message });
    }

    if (cleanFrom === cleanTo) {
      return res.status(400).json({ error: "Redirect source and destination cannot be identical (loop prevented)." });
    }

    let resolvedTarget;
    try {
      resolvedTarget = await resolveFinalTargetAndCheckLoop(cleanFrom, cleanTo);
    } catch (err) {
      return res.status(400).json({ error: err.message });
    }

    const existing = await Redirect.findOne({ fromPath: cleanFrom });
    if (existing) {
      return res.status(409).json({ error: `Redirect already exists for ${cleanFrom}` });
    }

    // Flatten existing chains pointing into cleanFrom
    await Redirect.updateMany(
      { toPath: cleanFrom, fromPath: { $ne: resolvedTarget } },
      { $set: { toPath: resolvedTarget } }
    );

    const rule = await Redirect.create({
      id: `redir-${Date.now()}`,
      fromPath: cleanFrom,
      toPath: resolvedTarget,
      statusCode: [301, 302, 307, 308].includes(Number(statusCode)) ? Number(statusCode) : 301,
      isActive: Boolean(isActive),
      source: "manual",
      notes,
    });

    res.status(201).json(rule);
  } catch (error) {
    res.status(500).json({ error: error.message || "Failed to create redirect rule" });
  }
};

exports.updateRedirect = async (req, res) => {
  try {
    const { id } = req.params;
    const body = { ...req.body };

    const existing = await Redirect.findOne({
      $or: [{ id }, { _id: id.match(/^[0-9a-fA-F]{24}$/) ? id : undefined }],
    });
    if (!existing) return res.status(404).json({ error: "Redirect rule not found" });

    try {
      if (body.fromPath) body.fromPath = normalizeInternalRedirectPath(body.fromPath);
      if (body.toPath) body.toPath = normalizeInternalRedirectPath(body.toPath);
    } catch (err) {
      return res.status(400).json({ error: err.message });
    }

    const nextFrom = body.fromPath || existing.fromPath;
    const nextTo = body.toPath || existing.toPath;

    if (nextFrom === nextTo) {
      return res.status(400).json({ error: "Source and destination paths cannot match." });
    }

    try {
      body.toPath = await resolveFinalTargetAndCheckLoop(nextFrom, nextTo);
    } catch (err) {
      return res.status(400).json({ error: err.message });
    }

    const updated = await Redirect.findOneAndUpdate(
      { id: existing.id },
      { $set: body },
      { new: true }
    );

    res.json(updated);
  } catch (error) {
    res.status(500).json({ error: error.message || "Failed to update redirect rule" });
  }
};

exports.deleteRedirect = async (req, res) => {
  try {
    const { id } = req.params;
    const deleted = await Redirect.findOneAndDelete({
      $or: [{ id }, { _id: id.match(/^[0-9a-fA-F]{24}$/) ? id : undefined }],
    });
    if (!deleted) return res.status(404).json({ error: "Redirect rule not found" });

    res.json({ success: true, message: "Redirect rule deleted" });
  } catch (error) {
    res.status(500).json({ error: error.message || "Failed to delete redirect rule" });
  }
};
