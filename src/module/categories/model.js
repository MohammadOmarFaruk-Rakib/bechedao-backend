import { collection } from "../../config/db.js";
import { toId } from "../../utils/helpers.js";
import { PUBLIC_LISTING_STATUSES } from "../../config/constants.js";

export function categoriesCollection() {
  return collection("categories");
}

export function listCategoriesFromDB(includeInactive) {
  const listingMatch = includeInactive
    ? {}
    : { status: { $in: PUBLIC_LISTING_STATUSES } };

  return categoriesCollection()
    .aggregate([
      ...(includeInactive ? [] : [{ $match: { isActive: true } }]),
      { $sort: { name: 1 } },
      {
        $lookup: {
          from: "listings",
          let: { categoryId: "$_id" },
          pipeline: [
            { $match: { $expr: { $eq: ["$categoryId", "$$categoryId"] }, ...listingMatch } },
            { $count: "count" },
          ],
          as: "listingStats",
        },
      },
      {
        $addFields: {
          listingCount: {
            $ifNull: [{ $arrayElemAt: ["$listingStats.count", 0] }, 0],
          },
        },
      },
      { $project: { listingStats: 0 } },
    ])
    .toArray();
}

export function findCategoryById(id) {
  return categoriesCollection().findOne({ _id: toId(id) });
}

export function findCategoryByName(name) {
  return categoriesCollection().findOne({
    name: { $regex: `^${name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}$`, $options: "i" },
  });
}

export function insertCategory(doc) {
  return categoriesCollection().insertOne(doc);
}

export function updateCategoryById(id, fields) {
  return categoriesCollection().findOneAndUpdate(
    { _id: toId(id) },
    { $set: { ...fields, updatedAt: new Date() } },
    { returnDocument: "after" },
  );
}

export function deleteCategoryById(id) {
  return categoriesCollection().deleteOne({ _id: toId(id) });
}

export function countListingsInCategory(id) {
  return collection("listings").countDocuments({ categoryId: toId(id) });
}

export function countListingsInCategoryAll() {
  return collection("listings").aggregate([
    { $group: { _id: "$categoryId", count: { $sum: 1 } } },
  ]).toArray();
}
