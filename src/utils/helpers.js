import { ObjectId } from "mongodb";

export const asyncHandler = (fn) => (req, res, next) =>
  Promise.resolve(fn(req, res, next)).catch(next);

export const validId = (id) =>
  typeof id === "string" && /^[0-9a-fA-F]{24}$/.test(id);

export const toId = (id) => new ObjectId(String(id));

export const escapeRegex = (value = "") =>
  String(value).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

export const cleanString = (value, max = 500) =>
  typeof value === "string" ? value.trim().slice(0, max) : "";

export function isHttpUrl(value) {
  if (typeof value !== "string" || value.length > 2048) return false;
  try {
    const url = new URL(value);
    return url.protocol === "http:" || url.protocol === "https:";
  } catch {
    return false;
  }
}

export function pagination(query = {}, { defaultLimit = 12, maxLimit = 50 } = {}) {
  const rawPage = Number.parseInt(query.page, 10);
  const rawLimit = Number.parseInt(query.limit, 10);
  const page = Number.isFinite(rawPage) && rawPage > 0 ? rawPage : 1;
  const limit = Number.isFinite(rawLimit)
    ? Math.min(maxLimit, Math.max(1, rawLimit))
    : defaultLimit;
  return { page, limit, skip: (page - 1) * limit };
}

export function paginationMeta(total, page, limit) {
  return {
    page,
    limit,
    total,
    totalPages: Math.max(1, Math.ceil(total / limit)),
  };
}

export function paged(result, total, page, limit) {
  return {
    success: true,
    data: result,
    pagination: paginationMeta(total, page, limit),
  };
}

export const paginatedResult = paged;

export function httpError(status, message, code) {
  const error = new Error(message);
  error.status = status;
  if (code) error.code = code;
  return error;
}

export function iso(date) {
  return date ? new Date(date).toISOString() : null;
}

export function toNumber(value) {
  if (value === null || value === undefined || value === "") return NaN;
  const number = Number(value);
  return Number.isFinite(number) ? number : NaN;
}
