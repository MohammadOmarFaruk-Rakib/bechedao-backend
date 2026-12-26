import { collection } from "../../config/db.js";
import { iso, toId } from "../../utils/helpers.js";

export function reviewsCollection() {
  return collection("reviews");
}

export function serializeReview(doc) {
  if (!doc) return null;
  const reviewer = doc.reviewer
    ? {
        id: doc.reviewer._id ? String(doc.reviewer._id) : null,
        name: doc.reviewer.name || "Bechedaw user",
        image: doc.reviewer.image || "",
      }
    : {
        id: doc.reviewerId ? String(doc.reviewerId) : null,
        name: "Bechedaw user",
        image: "",
      };
  return {
    id: String(doc._id),
    orderId: doc.orderId ? String(doc.orderId) : null,
    orderNumber: doc.order?.orderNumber || doc.orderNumber || "",
    listingId: doc.listingId ? String(doc.listingId) : null,
    listingTitle: doc.listing?.title || doc.listingTitle || "",
    sellerId: doc.sellerId ? String(doc.sellerId) : null,
    seller: doc.seller
      ? {
          id: String(doc.seller._id),
          name: doc.seller.name || "",
          businessName: doc.seller.businessName || "",
        }
      : null,
    reviewerId: doc.reviewerId ? String(doc.reviewerId) : null,
    reviewer,
    rating: Number(doc.rating) || 0,
    comment: doc.comment || "",
    createdAt: iso(doc.createdAt),
    updatedAt: iso(doc.updatedAt),
  };
}

const LOOKUP_STAGES = [
  {
    $lookup: {
      from: "user",
      localField: "reviewerId",
      foreignField: "_id",
      as: "reviewer",
    },
  },
  { $unwind: { path: "$reviewer", preserveNullAndEmptyArrays: true } },
  {
    $lookup: {
      from: "user",
      localField: "sellerId",
      foreignField: "_id",
      as: "seller",
    },
  },
  { $unwind: { path: "$seller", preserveNullAndEmptyArrays: true } },
  {
    $lookup: {
      from: "listings",
      localField: "listingId",
      foreignField: "_id",
      as: "listing",
    },
  },
  { $unwind: { path: "$listing", preserveNullAndEmptyArrays: true } },
  {
    $lookup: {
      from: "orders",
      localField: "orderId",
      foreignField: "_id",
      as: "order",
    },
  },
  { $unwind: { path: "$order", preserveNullAndEmptyArrays: true } },
];

export async function queryReviews({ filter, sort = { createdAt: -1, _id: -1 }, skip = 0, limit = 10 }) {
  const [result] = await reviewsCollection()
    .aggregate([
      { $match: filter },
      { $sort: sort },
      {
        $facet: {
          items: [{ $skip: skip }, { $limit: limit }, ...LOOKUP_STAGES],
          total: [{ $count: "count" }],
        },
      },
    ])
    .toArray();
  return {
    items: result?.items || [],
    total: result?.total?.[0]?.count || 0,
  };
}

/** Aggregated rating summary (average, count, star distribution) for a seller. */
export async function getSellerRatingSummary(sellerId) {
  const [result] = await reviewsCollection()
    .aggregate([
      { $match: { sellerId: toId(sellerId) } },
      {
        $group: {
          _id: null,
          average: { $avg: "$rating" },
          count: { $sum: 1 },
          five: { $sum: { $cond: [{ $eq: ["$rating", 5] }, 1, 0] } },
          four: { $sum: { $cond: [{ $eq: ["$rating", 4] }, 1, 0] } },
          three: { $sum: { $cond: [{ $eq: ["$rating", 3] }, 1, 0] } },
          two: { $sum: { $cond: [{ $eq: ["$rating", 2] }, 1, 0] } },
          one: { $sum: { $cond: [{ $eq: ["$rating", 1] }, 1, 0] } },
        },
      },
    ])
    .toArray();
  if (!result) {
    return {
      average: 0,
      count: 0,
      distribution: { 5: 0, 4: 0, 3: 0, 2: 0, 1: 0 },
    };
  }
  return {
    average: Math.round((result.average || 0) * 10) / 10,
    count: result.count || 0,
    distribution: {
      5: result.five || 0,
      4: result.four || 0,
      3: result.three || 0,
      2: result.two || 0,
      1: result.one || 0,
    },
  };
}
