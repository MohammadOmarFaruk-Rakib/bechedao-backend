import { collection } from "../../config/db.js";
import { toId } from "../../utils/helpers.js";
import { PUBLIC_LISTING_STATUSES } from "../../config/constants.js";

export function listingsCollection() {
  return collection("listings");
}

const LOOKUP_STAGES = [
  {
    $lookup: {
      from: "categories",
      localField: "categoryId",
      foreignField: "_id",
      as: "category",
    },
  },
  { $unwind: { path: "$category", preserveNullAndEmptyArrays: true } },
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
      from: "reviews",
      let: { sellerId: "$sellerId" },
      pipeline: [
        { $match: { $expr: { $eq: ["$sellerId", "$$sellerId"] } } },
        {
          $group: {
            _id: null,
            average: { $avg: "$rating" },
            count: { $sum: 1 },
          },
        },
      ],
      as: "sellerRating",
    },
  },
];

export function serializeListing(doc) {
  if (!doc) return null;
  const rating = Array.isArray(doc.sellerRating) ? doc.sellerRating[0] : doc.sellerRating;
  return {
    id: String(doc._id),
    title: doc.title || "",
    description: doc.description || "",
    images: Array.isArray(doc.images) ? doc.images : [],
    price: Number(doc.price) || 0,
    categoryId: doc.categoryId ? String(doc.categoryId) : null,
    category: doc.category
      ? {
          id: String(doc.category._id ?? doc.category.id),
          name: doc.category.name || "",
        }
      : null,
    condition: doc.condition || "used",
    location: doc.location || "",
    sellerId: doc.sellerId ? String(doc.sellerId) : null,
    seller: doc.seller
      ? {
          id: String(doc.seller._id ?? doc.seller.id),
          name: doc.seller.name || "",
          image: doc.seller.image || "",
          businessName: doc.seller.businessName || "",
          createdAt: doc.seller.createdAt || null,
        }
      : null,
    sellerRating: {
      average: rating?.average ? Math.round(rating.average * 10) / 10 : 0,
      count: rating?.count || 0,
    },
    status: doc.status || "pending",
    isFeatured: doc.isFeatured === true,
    views: Number(doc.views) || 0,
    rejectionReason: doc.rejectionReason || "",
    createdAt: doc.createdAt || null,
    updatedAt: doc.updatedAt || null,
  };
}

export async function queryListings({ filter, sort, skip, limit }) {
  const [result] = await listingsCollection()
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

export async function getListingWithRelations(id, { publicOnly = false } = {}) {
  const match = { _id: toId(id) };
  if (publicOnly) match.status = { $in: PUBLIC_LISTING_STATUSES };
  const items = await listingsCollection()
    .aggregate([{ $match: match }, ...LOOKUP_STAGES])
    .toArray();
  return items[0] || null;
}

export function findRawListingById(id) {
  return listingsCollection().findOne({ _id: toId(id) });
}

export function incrementListingViews(id) {
  return listingsCollection().findOneAndUpdate(
    { _id: toId(id), status: { $in: PUBLIC_LISTING_STATUSES } },
    { $inc: { views: 1 } },
    { returnDocument: "after" },
  );
}

export function insertListing(doc) {
  return listingsCollection().insertOne(doc);
}

export function updateListingById(id, fields) {
  return listingsCollection().findOneAndUpdate(
    { _id: toId(id) },
    { $set: { ...fields, updatedAt: new Date() } },
    { returnDocument: "after" },
  );
}

export function deleteListingById(id) {
  return listingsCollection().deleteOne({ _id: toId(id) });
}

export function hasActiveOrderForListing(id) {
  return collection("orders").countDocuments({
    listingId: toId(id),
    active: true,
  });
}

export function countPublicListingsBySeller(sellerId) {
  return listingsCollection().countDocuments({
    sellerId: toId(sellerId),
    status: { $in: PUBLIC_LISTING_STATUSES },
  });
}

export function removeListingFromWishlists(listingId) {
  const id = String(listingId);
  return collection("user").updateMany(
    { $or: [{ wishlist: id }, { wishlist: toId(id) }] },
    { $pull: { wishlist: { $in: [id, toId(id)] } } },
  );
}

/** Returns public listings for the given ids, preserving the order of `ids`. */
export async function getPublicListingsByIds(ids) {
  if (!Array.isArray(ids) || ids.length === 0) return [];
  const objectIds = ids.filter((id) => /^[0-9a-fA-F]{24}$/.test(String(id))).map(toId);
  if (objectIds.length === 0) return [];
  const items = await listingsCollection()
    .aggregate([
      { $match: { _id: { $in: objectIds }, status: { $in: PUBLIC_LISTING_STATUSES } } },
      ...LOOKUP_STAGES,
    ])
    .toArray();
  const byId = new Map(items.map((item) => [String(item._id), item]));
  return ids.map((id) => byId.get(String(id))).filter(Boolean);
}

export function getReviewsForListing(listingId, limit = 10) {
  return collection("reviews")
    .aggregate([
      { $match: { listingId: toId(listingId) } },
      { $sort: { createdAt: -1 } },
      { $limit: limit },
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
        $project: {
          _id: 1,
          rating: 1,
          comment: 1,
          createdAt: 1,
          reviewer: {
            id: "$reviewer._id",
            name: "$reviewer.name",
            image: "$reviewer.image",
          },
        },
      },
    ])
    .toArray();
}
