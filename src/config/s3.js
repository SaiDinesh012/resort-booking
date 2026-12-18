const { S3Client, PutObjectCommand, DeleteObjectCommand } = require("@aws-sdk/client-s3");
const { getSignedUrl } = require("@aws-sdk/s3-request-presigner");
const crypto = require("crypto");

const ALLOWED_MIME_TYPES = {
  "image/jpeg": "jpg",
  "image/jpg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
  "image/avif": "avif",
  "image/svg+xml": "svg",
};

const MAX_FILE_SIZE_BYTES = 10 * 1024 * 1024; // 10 MB

function getS3Config() {
  const region = process.env.AWS_REGION || "ap-south-1";
  const bucket = process.env.AWS_S3_BUCKET || "";
  const accessKeyId = process.env.AWS_ACCESS_KEY_ID || "";
  const secretAccessKey = process.env.AWS_SECRET_ACCESS_KEY || "";
  const cloudFrontDomain = (
    process.env.AWS_CLOUDFRONT_DOMAIN ||
    process.env.NEXT_PUBLIC_CLOUDFRONT_URL ||
    ""
  ).replace(/\/+$/, "");

  return { region, bucket, accessKeyId, secretAccessKey, cloudFrontDomain };
}

function isS3Configured() {
  const cfg = getS3Config();
  return Boolean(cfg.bucket && cfg.accessKeyId && cfg.secretAccessKey);
}

function createS3Client() {
  const cfg = getS3Config();
  return new S3Client({
    region: cfg.region,
    credentials: {
      accessKeyId: cfg.accessKeyId,
      secretAccessKey: cfg.secretAccessKey,
    },
  });
}

function getPublicMediaUrl(objectKey) {
  const { region, bucket, cloudFrontDomain } = getS3Config();
  const cleanKey = String(objectKey || "").replace(/^\/+/, "");
  if (cloudFrontDomain) {
    const base = cloudFrontDomain.startsWith("http")
      ? cloudFrontDomain
      : `https://${cloudFrontDomain}`;
    return `${base}/${cleanKey}`;
  }
  return `https://${bucket}.s3.${region}.amazonaws.com/${cleanKey}`;
}

function validateUploadInput({ fileName, mimeType, fileSizeBytes }) {
  if (!mimeType || !ALLOWED_MIME_TYPES[mimeType.toLowerCase()]) {
    throw new Error(
      `Unsupported file type (${mimeType || "unknown"}). Allowed: JPG, PNG, WebP, AVIF, SVG.`
    );
  }
  if (fileSizeBytes && Number(fileSizeBytes) > MAX_FILE_SIZE_BYTES) {
    throw new Error("File size exceeds maximum limit of 10 MB.");
  }
  const cleanName = String(fileName || "asset")
    .replace(/\.[^/.]+$/, "")
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "") || "asset";

  return {
    ext: ALLOWED_MIME_TYPES[mimeType.toLowerCase()],
    cleanName: cleanName.slice(0, 60),
    normalizedMime: mimeType.toLowerCase(),
  };
}

function buildObjectKey(category, cleanName, ext) {
  const safeCat = String(category || "resort")
    .toLowerCase()
    .replace(/[^a-z0-9-_]/g, "") || "resort";
  const rand = crypto.randomBytes(4).toString("hex");
  return `royalgrandin/${safeCat}/${Date.now()}-${rand}-${cleanName}.${ext}`;
}

async function createPresignedUploadUrl({ fileName, mimeType, fileSizeBytes, category = "resort" }) {
  if (!isS3Configured()) {
    throw new Error(
      "Amazon S3 is not configured. Please set AWS_S3_BUCKET, AWS_ACCESS_KEY_ID, AWS_SECRET_ACCESS_KEY, and AWS_REGION."
    );
  }

  const { ext, cleanName, normalizedMime } = validateUploadInput({
    fileName,
    mimeType,
    fileSizeBytes,
  });

  const objectKey = buildObjectKey(category, cleanName, ext);
  const { bucket } = getS3Config();
  const s3 = createS3Client();

  const command = new PutObjectCommand({
    Bucket: bucket,
    Key: objectKey,
    ContentType: normalizedMime,
    CacheControl: "public, max-age=31536000, immutable",
  });

  const uploadUrl = await getSignedUrl(s3, command, { expiresIn: 300 });
  const publicUrl = getPublicMediaUrl(objectKey);

  return {
    uploadUrl,
    objectKey,
    publicUrl,
    cdnUrl: publicUrl,
    ext,
    storageProvider: "s3",
    expiresIn: 300,
  };
}

async function uploadBufferToS3({ buffer, fileName, mimeType, category = "resort" }) {
  if (!isS3Configured()) {
    throw new Error(
      "Amazon S3 is not configured. Please set AWS_S3_BUCKET, AWS_ACCESS_KEY_ID, and AWS_SECRET_ACCESS_KEY."
    );
  }

  const { ext, cleanName, normalizedMime } = validateUploadInput({
    fileName,
    mimeType,
    fileSizeBytes: buffer.length,
  });

  const objectKey = buildObjectKey(category, cleanName, ext);
  const { bucket } = getS3Config();
  const s3 = createS3Client();

  await s3.send(
    new PutObjectCommand({
      Bucket: bucket,
      Key: objectKey,
      Body: buffer,
      ContentType: normalizedMime,
      CacheControl: "public, max-age=31536000, immutable",
    })
  );

  const publicUrl = getPublicMediaUrl(objectKey);
  return {
    objectKey,
    publicUrl,
    cdnUrl: publicUrl,
    ext,
    fileSizeKb: Math.max(1, Math.round(buffer.length / 1024)),
    storageProvider: "s3",
  };
}

async function deleteObjectFromS3(objectKey) {
  if (!objectKey || !isS3Configured()) return;
  const { bucket } = getS3Config();
  const s3 = createS3Client();
  await s3.send(new DeleteObjectCommand({ Bucket: bucket, Key: objectKey }));
}

module.exports = {
  ALLOWED_MIME_TYPES,
  MAX_FILE_SIZE_BYTES,
  getS3Config,
  isS3Configured,
  getPublicMediaUrl,
  createPresignedUploadUrl,
  uploadBufferToS3,
  deleteObjectFromS3,
};
