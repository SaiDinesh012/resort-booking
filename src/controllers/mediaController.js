const Media = require("../models/Media");
const {
  isS3Configured,
  createPresignedUploadUrl,
  uploadBufferToS3,
  deleteObjectFromS3,
} = require("../config/s3");
const { sanitizePlainText } = require("../utils/sanitize");

exports.getMedia = async (req, res) => {
  try {
    const { category } = req.query;
    const query = {};
    if (category && category !== "all") query.category = category;

    const mediaItems = await Media.find(query).sort({ createdAt: -1 });
    res.json(mediaItems);
  } catch (error) {
    res.status(500).json({ error: error.message || "Failed to fetch media" });
  }
};

exports.getMediaById = async (req, res) => {
  try {
    const { id } = req.params;
    const media = await Media.findOne({ id });
    if (!media) return res.status(404).json({ error: "Media item not found" });

    res.json(media);
  } catch (error) {
    res.status(500).json({ error: error.message || "Failed to fetch media item" });
  }
};

exports.presignMediaUpload = async (req, res) => {
  try {
    const { fileName, mimeType, fileSizeBytes, category } = req.body || {};
    if (!fileName || !mimeType) {
      return res.status(400).json({ error: "fileName and mimeType are required." });
    }

    if (!isS3Configured()) {
      return res.status(503).json({
        configured: false,
        error:
          "Amazon S3 upload is not configured. Set AWS_S3_BUCKET, AWS_ACCESS_KEY_ID, AWS_SECRET_ACCESS_KEY, and AWS_REGION on the server.",
      });
    }

    const presigned = await createPresignedUploadUrl({
      fileName,
      mimeType,
      fileSizeBytes,
      category: category || "resort",
    });

    res.json({
      configured: true,
      ...presigned,
    });
  } catch (error) {
    res.status(400).json({ error: error.message || "Failed to generate S3 presigned URL" });
  }
};

exports.createMedia = async (req, res) => {
  try {
    const body = { ...req.body };
    const title = sanitizePlainText(body.title);
    const altText = sanitizePlainText(body.altText || title);

    let finalUrl = body.cdnUrl || body.url || "";
    let finalThumbnail = body.thumbnailUrl || finalUrl;
    let objectKey = body.objectKey || "";
    let cdnUrl = body.cdnUrl || "";
    let storageProvider = body.storageProvider || (objectKey ? "s3" : "external");
    let mimeType = body.mimeType || "image/jpeg";
    let format = body.format || "jpg";
    let fileSizeKb = Number(body.fileSizeKb) || 250;

    // Server-side base64 upload path to Private S3 bucket -> CloudFront URL
    if (body.fileData && typeof body.fileData === "string" && body.fileData.startsWith("data:image/")) {
      if (!isS3Configured()) {
        return res.status(503).json({
          error:
            "Amazon S3 is not configured on the backend. Configure AWS_S3_BUCKET, AWS_ACCESS_KEY_ID, and AWS_SECRET_ACCESS_KEY to upload files.",
        });
      }

      const match = body.fileData.match(/^data:(image\/[a-zA-Z0-9+.-]+);base64,(.+)$/);
      if (!match) {
        return res.status(400).json({ error: "Invalid base64 image format." });
      }
      mimeType = match[1];
      const buffer = Buffer.from(match[2], "base64");
      const uploaded = await uploadBufferToS3({
        buffer,
        fileName: body.fileName || title || "upload",
        mimeType,
        category: body.category || "resort",
      });
      objectKey = uploaded.objectKey;
      finalUrl = uploaded.publicUrl;
      finalThumbnail = uploaded.publicUrl;
      cdnUrl = uploaded.cdnUrl;
      storageProvider = "s3";
      format = uploaded.ext;
      fileSizeKb = uploaded.fileSizeKb;
    } else if (finalUrl && finalUrl.includes("res.cloudinary.com")) {
      storageProvider = "cloudinary";
    }

    if (!title || !finalUrl) {
      return res.status(400).json({ error: "Title and a valid image file or URL are required." });
    }

    const id = body.id || `med-${Date.now()}`;
    const newMedia = await Media.create({
      id,
      title,
      altText,
      fileName: body.fileName || `royalgrandin-${Date.now()}.${format}`,
      url: finalUrl,
      thumbnailUrl: finalThumbnail,
      objectKey,
      cdnUrl: cdnUrl || finalUrl,
      storageProvider,
      mimeType,
      category: body.category || "resort",
      width: Number(body.width) || 1200,
      height: Number(body.height) || 800,
      fileSizeKb,
      format,
      usedIn: Array.isArray(body.usedIn) ? body.usedIn : [],
      isPrimary: Boolean(body.isPrimary),
    });

    res.status(201).json(newMedia);
  } catch (error) {
    res.status(500).json({ error: error.message || "Failed to create media item" });
  }
};

exports.updateMedia = async (req, res) => {
  try {
    const { id } = req.params;
    const updates = { ...req.body };
    if (updates.title) updates.title = sanitizePlainText(updates.title);
    if (updates.altText !== undefined) updates.altText = sanitizePlainText(updates.altText);

    const updatedMedia = await Media.findOneAndUpdate({ id }, { $set: updates }, { new: true });
    if (!updatedMedia) return res.status(404).json({ error: "Media item not found" });

    res.json(updatedMedia);
  } catch (error) {
    res.status(500).json({ error: error.message || "Failed to update media item" });
  }
};

exports.deleteMedia = async (req, res) => {
  try {
    const { id } = req.params;
    const existing = await Media.findOne({ id });
    if (!existing) return res.status(404).json({ error: "Media item not found" });

    if (existing.objectKey && existing.storageProvider === "s3") {
      try {
        await deleteObjectFromS3(existing.objectKey);
      } catch (s3Err) {
        console.warn("S3 delete object warning:", s3Err.message);
      }
    }

    await Media.findOneAndDelete({ id });
    res.json({ success: true, message: "Media item deleted successfully" });
  } catch (error) {
    res.status(500).json({ error: error.message || "Failed to delete media item" });
  }
};
