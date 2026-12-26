import {
  getSellerRatingSummary,
  queryReviews,
  reviewsCollection,
  serializeReview,
} from "./model.js";
import { collection } from "../../config/db.js";
import {
  cleanString,
  httpError,
  paged,
  pagination,
  toId,
  validId,
} from "../../utils/helpers.js";
import { notify } from "../../utils/notifications.js";

function validateRating(value) {
  const rating = Number(value);
  if (!Number.isInteger(rating) || rating < 1 || rating > 5) {
    throw httpError(400, "Rating must be a whole number between 1 and 5");
  }
  return rating;
}

export async function createReview(req, res) {
  const orderId = cleanString(req.body?.orderId, 24);
  if (!validId(orderId)) throw httpError(400, "A valid order ID is required");
  const rating = validateRating(req.body?.rating);
  const comment = cleanString(req.body?.comment, 1000);

  const order = await collection("orders").findOne({ _id: toId(orderId) });
  if (!order) throw httpError(404, "Order not found");
  if (String(order.buyerId) !== req.user.id) {
    throw httpError(403, "Only the buyer of this order can leave a review");
  }
  if (order.status !== "delivered") {
    throw httpError(409, "You can only review orders that have been delivered", "ORDER_NOT_DELIVERED");
  }

  const existing = await reviewsCollection().findOne({ orderId: order._id });
  if (existing) {
    throw httpError(409, "You have already reviewed this order", "REVIEW_EXISTS");
  }

  const now = new Date();
  const doc = {
    orderId: order._id,
    orderNumber: order.orderNumber || "",
    listingId: order.listingId,
    listingTitle: order.listingSnapshot?.title || "",
    sellerId: order.sellerId,
    reviewerId: order.buyerId,
    rating,
    comment,
    createdAt: now,
    updatedAt: now,
  };

  let result;
  try {
    result = await reviewsCollection().insertOne(doc);
  } catch (error) {
    if (error?.code === 11000) {
      throw httpError(409, "You have already reviewed this order", "REVIEW_EXISTS");
    }
    throw error;
  }

  await notify(
    order.sellerId,
    "review_received",
    "New review received",
    `${req.user.name || "A buyer"} rated order ${order.orderNumber} ${rating} out of 5.`,
    result.insertedId,
  );

  const created = await reviewsCollection().aggregate([
    { $match: { _id: result.insertedId } },
    {
      $lookup: {
        from: "user",
        localField: "reviewerId",
        foreignField: "_id",
        as: "reviewer",
      },
    },
    { $unwind: { path: "$reviewer", preserveNullAndEmptyArrays: true } },
  ]).toArray();

  res.status(201).json({
    success: true,
    message: "Thank you for your review",
    data: serializeReview(created[0] || { ...doc, _id: result.insertedId }),
  });
}

export async function myReviews(req, res) {
  const { page, limit, skip } = pagination(req.query, { defaultLimit: 10, maxLimit: 50 });
  const { items, total } = await queryReviews({
    filter: { reviewerId: toId(req.user.id) },
    skip,
    limit,
  });
  res.json(paged(items.map(serializeReview), total, page, limit));
}

export async function sellerReviews(req, res) {
  const { sellerId } = req.params;
  if (!validId(sellerId)) throw httpError(400, "Invalid seller ID");
  const { page, limit, skip } = pagination(req.query, { defaultLimit: 5, maxLimit: 50 });
  const [summary, { items, total }] = await Promise.all([
    getSellerRatingSummary(sellerId),
    queryReviews({ filter: { sellerId: toId(sellerId) }, skip, limit }),
  ]);
  res.json({
    ...paged(items.map(serializeReview), total, page, limit),
    summary,
  });
}

export async function recentReviews(req, res) {
  const rawLimit = Number.parseInt(req.query.limit, 10);
  const limit = Number.isFinite(rawLimit) ? Math.min(12, Math.max(1, rawLimit)) : 6;
  const { items } = await queryReviews({
    filter: { comment: { $ne: "" } },
    skip: 0,
    limit,
  });
  res.json({ success: true, data: items.map(serializeReview) });
}

export async function adminListReviews(req, res) {
  const { page, limit, skip } = pagination(req.query, { defaultLimit: 10, maxLimit: 50 });
  const filter = {};

  const rating = Number.parseInt(req.query.rating, 10);
  if (req.query.rating !== undefined && req.query.rating !== "") {
    if (!Number.isInteger(rating) || rating < 1 || rating > 5) {
      throw httpError(400, "Rating filter must be between 1 and 5");
    }
    filter.rating = rating;
  }

  const sellerId = cleanString(req.query.sellerId, 24);
  if (sellerId) {
    if (!validId(sellerId)) throw httpError(400, "Invalid seller filter");
    filter.sellerId = toId(sellerId);
  }

  const reviewerId = cleanString(req.query.reviewerId, 24);
  if (reviewerId) {
    if (!validId(reviewerId)) throw httpError(400, "Invalid reviewer filter");
    filter.reviewerId = toId(reviewerId);
  }

  const search = cleanString(req.query.search, 100);
  if (search) {
    filter.comment = { $regex: search.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), $options: "i" };
  }

  const { items, total } = await queryReviews({ filter, skip, limit });
  res.json(paged(items.map(serializeReview), total, page, limit));
}

export async function deleteReview(req, res) {
  const { id } = req.params;
  if (!validId(id)) throw httpError(400, "Invalid review ID");
  const review = await reviewsCollection().findOne({ _id: toId(id) });
  if (!review) throw httpError(404, "Review not found");
  await reviewsCollection().deleteOne({ _id: review._id });
  await notify(
    review.reviewerId,
    "review_removed",
    "Review removed",
    "Your review was removed by a moderator because it did not follow our community guidelines.",
    null,
  );
  res.json({ success: true, message: "Review deleted" });
}
