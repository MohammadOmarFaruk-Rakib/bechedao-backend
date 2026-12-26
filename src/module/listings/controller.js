import {
  countPublicListingsBySeller,
  deleteListingById,
  findRawListingById,
  getListingWithRelations,
  getReviewsForListing,
  hasActiveOrderForListing,
  incrementListingViews,
  insertListing,
  queryListings,
  removeListingFromWishlists,
  serializeListing,
  updateListingById,
} from "./model.js";
import { findCategoryById } from "../categories/model.js";
import { collection } from "../../config/db.js";
import {
  MAX_LISTING_IMAGES,
  MAX_LISTING_PRICE,
  MIN_LISTING_PRICE,
  LISTING_CONDITIONS,
  LISTING_STATUSES,
  PUBLIC_LISTING_STATUSES,
} from "../../config/constants.js";
import {
  cleanString,
  escapeRegex,
  httpError,
  isHttpUrl,
  iso,
  paged,
  pagination,
  toId,
  toNumber,
  validId,
} from "../../utils/helpers.js";
import { notify } from "../../utils/notifications.js";

const SORT_OPTIONS = {
  newest: { createdAt: -1, _id: -1 },
  price_asc: { price: 1, createdAt: -1 },
  price_desc: { price: -1, createdAt: -1 },
  popularity: { views: -1, createdAt: -1 },
};

function resolveSort(value) {
  const key = cleanString(value, 30) || "newest";
  if (!SORT_OPTIONS[key]) {
    throw httpError(400, "Invalid sort option");
  }
  return SORT_OPTIONS[key];
}

function parseOptionalNumber(value, label) {
  if (value === undefined || value === null || value === "") return undefined;
  const number = toNumber(value);
  if (Number.isNaN(number) || number < 0) {
    throw httpError(400, `${label} must be a valid non-negative number`);
  }
  return number;
}

function validateListingFields(body, { partial = false } = {}) {
  const fields = {};

  if (!partial || body.title !== undefined) {
    const title = cleanString(body.title, 120);
    if (title.length < 3) throw httpError(400, "Title must be at least 3 characters");
    fields.title = title;
  }

  if (!partial || body.description !== undefined) {
    const description = cleanString(body.description, 5000);
    if (description.length < 10) {
      throw httpError(400, "Description must be at least 10 characters");
    }
    fields.description = description;
  }

  if (!partial || body.price !== undefined) {
    const price = toNumber(body.price);
    if (
      Number.isNaN(price) ||
      price < MIN_LISTING_PRICE ||
      price > MAX_LISTING_PRICE
    ) {
      throw httpError(
        400,
        `Price must be between ${MIN_LISTING_PRICE} and ${MAX_LISTING_PRICE} BDT`,
      );
    }
    fields.price = Math.round(price * 100) / 100;
  }

  if (!partial || body.condition !== undefined) {
    const condition = cleanString(body.condition, 20);
    if (!LISTING_CONDITIONS.includes(condition)) {
      throw httpError(400, "Condition must be new, like-new, used or refurbished");
    }
    fields.condition = condition;
  }

  if (!partial || body.location !== undefined) {
    const location = cleanString(body.location, 80);
    if (location.length < 2) throw httpError(400, "Location must be at least 2 characters");
    fields.location = location;
  }

  if (!partial || body.categoryId !== undefined) {
    const categoryId = cleanString(body.categoryId, 24);
    if (!validId(categoryId)) throw httpError(400, "A valid category is required");
    fields.categoryId = toId(categoryId);
  }

  if (!partial || body.images !== undefined) {
    const images = Array.isArray(body.images)
      ? body.images.map((image) => cleanString(image, 2048)).filter(Boolean)
      : [];
    if (images.length < 1 || images.length > MAX_LISTING_IMAGES) {
      throw httpError(400, `Provide between 1 and ${MAX_LISTING_IMAGES} images`);
    }
    if (images.some((image) => !isHttpUrl(image))) {
      throw httpError(400, "Each image must be a valid http(s) URL");
    }
    fields.images = images;
  }

  return fields;
}

async function assertCategoryUsable(categoryId) {
  const category = await findCategoryById(categoryId);
  if (!category) throw httpError(400, "Selected category does not exist");
  if (category.isActive === false) throw httpError(400, "Selected category is inactive");
  return category;
}

async function notifyAdmins(type, title, message, relatedId) {
  try {
    const admins = await collection("user")
      .find({ role: "admin", isBanned: { $ne: true } }, { projection: { _id: 1 } })
      .toArray();
    await Promise.all(
      admins.map((admin) => notify(admin._id, type, title, message, relatedId)),
    );
  } catch (error) {
    console.error("Admin notification failed:", error.message);
  }
}

export async function listListings(req, res) {
  const { page, limit, skip } = pagination(req.query, { defaultLimit: 12, maxLimit: 24 });
  const filter = { status: { $in: PUBLIC_LISTING_STATUSES } };

  const search = cleanString(req.query.search, 100);
  if (search) {
    const regex = new RegExp(escapeRegex(search), "i");
    filter.$or = [{ title: regex }, { description: regex }];
  }

  const category = cleanString(req.query.category, 24);
  if (category) {
    if (!validId(category)) throw httpError(400, "Invalid category filter");
    filter.categoryId = toId(category);
  }

  const condition = cleanString(req.query.condition, 20);
  if (condition) {
    if (!LISTING_CONDITIONS.includes(condition)) throw httpError(400, "Invalid condition filter");
    filter.condition = condition;
  }

  const location = cleanString(req.query.location, 80);
  if (location) {
    filter.location = { $regex: escapeRegex(location), $options: "i" };
  }

  const sellerId = cleanString(req.query.sellerId, 24);
  if (sellerId) {
    if (!validId(sellerId)) throw httpError(400, "Invalid seller filter");
    filter.sellerId = toId(sellerId);
  }

  const minPrice = parseOptionalNumber(req.query.minPrice, "Minimum price");
  const maxPrice = parseOptionalNumber(req.query.maxPrice, "Maximum price");
  if (minPrice !== undefined || maxPrice !== undefined) {
    filter.price = {};
    if (minPrice !== undefined) filter.price.$gte = minPrice;
    if (maxPrice !== undefined) filter.price.$lte = maxPrice;
    if (minPrice !== undefined && maxPrice !== undefined && minPrice > maxPrice) {
      throw httpError(400, "Minimum price cannot be greater than maximum price");
    }
  }

  const sort = resolveSort(req.query.sort);
  const { items, total } = await queryListings({ filter, sort, skip, limit });
  res.json(paged(items.map(serializeListing), total, page, limit));
}

export async function featuredListings(req, res) {
  const rawLimit = Number.parseInt(req.query.limit, 10);
  const limit = Number.isFinite(rawLimit) ? Math.min(12, Math.max(1, rawLimit)) : 8;
  const { items } = await queryListings({
    filter: { status: { $in: PUBLIC_LISTING_STATUSES }, isFeatured: true },
    sort: SORT_OPTIONS.newest,
    skip: 0,
    limit,
  });
  res.json({ success: true, data: items.map(serializeListing) });
}

export async function manageListings(req, res) {
  const { page, limit, skip } = pagination(req.query, { defaultLimit: 10, maxLimit: 50 });
  const filter = {};

  const status = cleanString(req.query.status, 20);
  if (status) {
    if (!LISTING_STATUSES.includes(status)) throw httpError(400, "Invalid status filter");
    filter.status = status;
  }

  const search = cleanString(req.query.search, 100);
  if (search) {
    const regex = new RegExp(escapeRegex(search), "i");
    filter.$or = [{ title: regex }, { description: regex }, { location: regex }];
  }

  const category = cleanString(req.query.category, 24);
  if (category) {
    if (!validId(category)) throw httpError(400, "Invalid category filter");
    filter.categoryId = toId(category);
  }

  const condition = cleanString(req.query.condition, 20);
  if (condition) {
    if (!LISTING_CONDITIONS.includes(condition)) throw httpError(400, "Invalid condition filter");
    filter.condition = condition;
  }

  const sellerId = cleanString(req.query.sellerId, 24);
  if (sellerId) {
    if (!validId(sellerId)) throw httpError(400, "Invalid seller filter");
    filter.sellerId = toId(sellerId);
  }

  const rawSort = cleanString(req.query.sort, 30) || "newest";
  let sort;
  if (rawSort === "oldest") {
    sort = { createdAt: 1, _id: 1 };
  } else {
    sort = resolveSort(rawSort);
  }

  const { items, total } = await queryListings({ filter, sort, skip, limit });
  res.json(paged(items.map(serializeListing), total, page, limit));
}

export async function pendingListings(req, res) {
  const { page, limit, skip } = pagination(req.query, { defaultLimit: 10, maxLimit: 50 });
  const { items, total } = await queryListings({
    filter: { status: "pending" },
    sort: { createdAt: 1, _id: 1 },
    skip,
    limit,
  });
  res.json(paged(items.map(serializeListing), total, page, limit));
}

export async function myListings(req, res) {
  const { page, limit, skip } = pagination(req.query, { defaultLimit: 10, maxLimit: 50 });
  const filter = { sellerId: toId(req.user.id) };
  const status = cleanString(req.query.status, 20);
  if (status) {
    if (!LISTING_STATUSES.includes(status)) throw httpError(400, "Invalid status filter");
    filter.status = status;
  }
  const search = cleanString(req.query.search, 100);
  if (search) {
    const regex = new RegExp(escapeRegex(search), "i");
    filter.$or = [{ title: regex }, { description: regex }];
  }
  const sort = resolveSort(req.query.sort);
  const { items, total } = await queryListings({ filter, sort, skip, limit });
  res.json(paged(items.map(serializeListing), total, page, limit));
}

export async function getListingById(req, res) {
  const { id } = req.params;
  if (!validId(id)) throw httpError(400, "Invalid listing ID");

  const raw = await findRawListingById(id);
  if (!raw) throw httpError(404, "Listing not found");

  const isPublic = PUBLIC_LISTING_STATUSES.includes(raw.status);
  const isOwner = req.user && String(raw.sellerId) === req.user.id;
  const isAdmin = req.user?.role === "admin";

  if (!isPublic && !isOwner && !isAdmin) {
    throw httpError(404, "Listing not found");
  }

  if (isPublic) {
    await incrementListingViews(id);
  }
  const doc = await getListingWithRelations(id);
  if (!doc) throw httpError(404, "Listing not found");

  const [reviews, relatedRaw] = await Promise.all([
    getReviewsForListing(id, 10),
    isPublic && doc.categoryId
      ? queryListings({
          filter: {
            status: { $in: PUBLIC_LISTING_STATUSES },
            categoryId: doc.categoryId,
            _id: { $ne: doc._id },
          },
          sort: SORT_OPTIONS.newest,
          skip: 0,
          limit: 4,
        })
      : Promise.resolve({ items: [] }),
  ]);

  res.json({
    success: true,
    data: {
      ...serializeListing(doc),
      reviews: reviews.map((review) => ({
        id: String(review._id),
        rating: review.rating,
        comment: review.comment || "",
        createdAt: iso(review.createdAt),
        reviewer: {
          id: review.reviewer?.id ? String(review.reviewer.id) : null,
          name: review.reviewer?.name || "Bechedaw user",
          image: review.reviewer?.image || "",
        },
      })),
      related: (relatedRaw.items || []).map(serializeListing),
    },
  });
}

export async function createListing(req, res) {
  if (!req.body || typeof req.body !== "object" || Array.isArray(req.body)) {
    throw httpError(400, "Listing data is required");
  }
  const fields = validateListingFields(req.body);
  await assertCategoryUsable(fields.categoryId);

  const now = new Date();
  const doc = {
    ...fields,
    sellerId: toId(req.user.id),
    status: "pending",
    isFeatured: false,
    views: 0,
    rejectionReason: "",
    createdAt: now,
    updatedAt: now,
  };
  const result = await insertListing(doc);

  await notifyAdmins(
    "listing_created",
    "New listing awaiting review",
    `${req.user.name || "A seller"} submitted "${doc.title}" for approval.`,
    result.insertedId,
  );

  const created = await getListingWithRelations(result.insertedId);
  res.status(201).json({
    success: true,
    message: "Listing submitted for review",
    data: serializeListing(created),
  });
}

export async function updateListing(req, res) {
  const { id } = req.params;
  if (!validId(id)) throw httpError(400, "Invalid listing ID");
  const existing = await findRawListingById(id);
  if (!existing) throw httpError(404, "Listing not found");

  const isOwner = String(existing.sellerId) === req.user.id;
  const isAdmin = req.user.role === "admin";
  if (!isOwner && !isAdmin) throw httpError(403, "You can only edit your own listings");

  if (existing.status === "sold") throw httpError(409, "Sold listings can no longer be edited");
  if (await hasActiveOrderForListing(id)) {
    throw httpError(409, "This listing has an active order and cannot be edited");
  }

  const body = req.body && typeof req.body === "object" && !Array.isArray(req.body) ? req.body : {};
  const fields = validateListingFields(body, { partial: true });
  if (Object.keys(fields).length === 0) {
    throw httpError(400, "At least one field is required to update");
  }
  if (fields.categoryId) await assertCategoryUsable(fields.categoryId);

  // Seller edits go back through moderation; admins keep the current status.
  if (!isAdmin && existing.status !== "pending") {
    fields.status = "pending";
    fields.rejectionReason = "";
  }

  const updated = await updateListingById(id, fields);
  const withRelations = await getListingWithRelations(updated._id);
  res.json({
    success: true,
    message:
      !isAdmin && existing.status !== "pending"
        ? "Listing updated and resubmitted for review"
        : "Listing updated",
    data: serializeListing(withRelations),
  });
}

export async function deleteListing(req, res) {
  const { id } = req.params;
  if (!validId(id)) throw httpError(400, "Invalid listing ID");
  const existing = await findRawListingById(id);
  if (!existing) throw httpError(404, "Listing not found");

  const isOwner = String(existing.sellerId) === req.user.id;
  const isAdmin = req.user.role === "admin";
  if (!isOwner && !isAdmin) throw httpError(403, "You can only delete your own listings");
  if (await hasActiveOrderForListing(id)) {
    throw httpError(409, "This listing has an active order and cannot be deleted");
  }

  await deleteListingById(id);
  await removeListingFromWishlists(toId(id));
  res.json({ success: true, message: "Listing deleted" });
}

export async function approveListing(req, res) {
  const { id } = req.params;
  if (!validId(id)) throw httpError(400, "Invalid listing ID");
  const existing = await findRawListingById(id);
  if (!existing) throw httpError(404, "Listing not found");
  if (!["pending", "rejected"].includes(existing.status)) {
    throw httpError(409, `Listing cannot be approved from status "${existing.status}"`);
  }

  await updateListingById(id, {
    status: "approved",
    rejectionReason: "",
    approvedAt: new Date(),
    approvedBy: toId(req.user.id),
  });

  await notify(
    existing.sellerId,
    "listing_approved",
    "Listing approved",
    `Your listing "${existing.title}" is now live on Bechedaw.`,
    id,
  );

  const doc = await getListingWithRelations(id);
  res.json({ success: true, message: "Listing approved", data: serializeListing(doc) });
}

export async function rejectListing(req, res) {
  const { id } = req.params;
  if (!validId(id)) throw httpError(400, "Invalid listing ID");
  const existing = await findRawListingById(id);
  if (!existing) throw httpError(404, "Listing not found");
  if (!["pending", "approved", "active"].includes(existing.status)) {
    throw httpError(409, `Listing cannot be rejected from status "${existing.status}"`);
  }

  const reason = cleanString(req.body?.reason, 500);
  if (reason.length < 3) {
    throw httpError(400, "A rejection reason of at least 3 characters is required");
  }

  await updateListingById(id, {
    status: "rejected",
    rejectionReason: reason,
    rejectedAt: new Date(),
    rejectedBy: toId(req.user.id),
  });

  await notify(
    existing.sellerId,
    "listing_rejected",
    "Listing needs changes",
    `Your listing "${existing.title}" was rejected. Reason: ${reason}`,
    id,
  );

  const doc = await getListingWithRelations(id);
  res.json({ success: true, message: "Listing rejected", data: serializeListing(doc) });
}

export async function featureListing(req, res) {
  const { id } = req.params;
  if (!validId(id)) throw httpError(400, "Invalid listing ID");
  const existing = await findRawListingById(id);
  if (!existing) throw httpError(404, "Listing not found");
  if (typeof req.body?.isFeatured !== "boolean") {
    throw httpError(400, "isFeatured must be true or false");
  }
  if (req.body.isFeatured && !PUBLIC_LISTING_STATUSES.includes(existing.status)) {
    throw httpError(409, "Only approved listings can be featured");
  }

  const updated = await updateListingById(id, { isFeatured: req.body.isFeatured });
  res.json({
    success: true,
    message: updated.isFeatured ? "Listing featured" : "Listing removed from featured",
    data: serializeListing(updated),
  });
}

export { countPublicListingsBySeller };
