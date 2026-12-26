import { cleanString, httpError } from "../../utils/helpers.js";

const MAX_BYTES = 5 * 1024 * 1024;
const ALLOWED_MIME = ["image/jpeg", "image/jpg", "image/png", "image/webp", "image/gif"];

/* ------------------------------ Rate limiting ----------------------------- */

const buckets = new Map();
function enforceRate(key, max, windowMs, message) {
  const now = Date.now();
  if (buckets.size > 2000) {
    for (const [bucketKey, bucket] of buckets) {
      if (bucket.resetAt <= now) buckets.delete(bucketKey);
    }
  }
  let bucket = buckets.get(key);
  if (!bucket || bucket.resetAt <= now) {
    bucket = { count: 0, resetAt: now + windowMs };
    buckets.set(key, bucket);
  }
  bucket.count += 1;
  if (bucket.count > max) {
    throw httpError(429, message, "UPLOAD_RATE_LIMITED");
  }
}

function detectMime(buffer) {
  if (buffer.length >= 3 && buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
    return "image/jpeg";
  }
  if (
    buffer.length >= 8 &&
    buffer[0] === 0x89 &&
    buffer[1] === 0x50 &&
    buffer[2] === 0x4e &&
    buffer[3] === 0x47 &&
    buffer[4] === 0x0d &&
    buffer[5] === 0x0a &&
    buffer[6] === 0x1a &&
    buffer[7] === 0x0a
  ) {
    return "image/png";
  }
  if (
    buffer.length >= 6 &&
    buffer.subarray(0, 4).toString("ascii") === "GIF8"
  ) {
    return "image/gif";
  }
  if (
    buffer.length >= 12 &&
    buffer.subarray(0, 4).toString("ascii") === "RIFF" &&
    buffer.subarray(8, 12).toString("ascii") === "WEBP"
  ) {
    return "image/webp";
  }
  return null;
}

function parseImagePayload(body) {
  const raw = typeof body?.image === "string" ? body.image.trim() : "";
  if (!raw) throw httpError(400, "An image is required");

  let base64 = raw;
  let declaredMime = "";
  const match = /^data:([a-zA-Z0-9.+/-]+);base64,(.*)$/s.exec(raw);
  if (match) {
    declaredMime = match[1].toLowerCase();
    base64 = match[2];
  }
  if (declaredMime && !ALLOWED_MIME.includes(declaredMime)) {
    throw httpError(400, "Only JPEG, PNG, WEBP or GIF images are allowed");
  }
  if (!/^[A-Za-z0-9+/=\s]+$/.test(base64)) {
    throw httpError(400, "Image data must be base64 encoded");
  }
  base64 = base64.replace(/\s+/g, "");

  // Cheap pre-check before decoding: base64 inflates size by ~4/3.
  if (Math.ceil((base64.length * 3) / 4) > MAX_BYTES + 1024) {
    throw httpError(413, "Image is too large. Maximum size is 5 MB.");
  }
  const buffer = Buffer.from(base64, "base64");
  if (buffer.length === 0) throw httpError(400, "Image data is empty");
  if (buffer.length > MAX_BYTES) {
    throw httpError(413, "Image is too large. Maximum size is 5 MB.");
  }
  const detected = detectMime(buffer);
  if (!detected) {
    throw httpError(400, "Only JPEG, PNG, WEBP or GIF images are allowed");
  }
  return { base64, mime: detected, size: buffer.length };
}

async function uploadToImgBB({ base64, name }) {
  const key = process.env.IMGBB_API_KEY;
  if (!key) {
    throw httpError(
      503,
      "Image uploads are not configured yet. Please add IMGBB_API_KEY on the server.",
      "UPLOADS_NOT_CONFIGURED",
    );
  }
  const params = new URLSearchParams();
  params.set("image", base64);
  if (name) params.set("name", name);

  let response;
  try {
    response = await fetch(`https://api.imgbb.com/1/upload?key=${encodeURIComponent(key)}`, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: params.toString(),
      cache: "no-store",
      signal: AbortSignal.timeout(30000),
    });
  } catch {
    throw httpError(502, "Image hosting service is unreachable. Please try again.", "UPLOAD_FAILED");
  }
  const data = await response.json().catch(() => null);
  const url = data?.data?.url || data?.data?.display_url;
  if (!response.ok || !data?.success || !url) {
    throw httpError(
      502,
      data?.error?.message || "Image upload failed. Please try a different image.",
      "UPLOAD_FAILED",
    );
  }
  return {
    url,
    displayUrl: data.data.display_url || url,
    thumb: data.data.thumb?.url || url,
    deleteUrl: data.data.delete_url || "",
    size: data.data.size || null,
  };
}

function safeName(body, fallback) {
  const raw = cleanString(body?.name, 60).replace(/[^a-zA-Z0-9_-]/g, "");
  return raw || fallback;
}

export async function uploadImage(req, res) {
  const ip = req.ip || req.socket?.remoteAddress || "unknown";
  enforceRate(
    `upload:image:${ip}`,
    10,
    60 * 1000,
    "Too many uploads. Please wait a minute and try again.",
  );
  const { base64, mime } = parseImagePayload(req.body);
  const uploaded = await uploadToImgBB({
    base64,
    name: safeName(req.body, `bechedaw-${Date.now()}`),
  });
  res.status(201).json({
    success: true,
    message: "Image uploaded",
    data: { ...uploaded, mime },
  });
}

export async function uploadDocument(req, res) {
  enforceRate(
    `upload:document:${req.user.id}`,
    6,
    60 * 1000,
    "Too many uploads. Please wait a minute and try again.",
  );
  const { base64, mime } = parseImagePayload(req.body);
  const uploaded = await uploadToImgBB({
    base64,
    name: safeName(req.body, `bechedaw-doc-${Date.now()}`),
  });
  res.status(201).json({
    success: true,
    message: "Document uploaded",
    data: { ...uploaded, mime },
  });
}
