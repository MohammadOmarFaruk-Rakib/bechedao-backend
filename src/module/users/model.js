import { collection } from "../../config/db.js";
import { toId } from "../../utils/helpers.js";

export function usersCollection() {
  return collection("user");
}

export function findUserById(id) {
  return usersCollection().findOne({ _id: toId(id) });
}

export function updateUserFields(id, fields) {
  return usersCollection().findOneAndUpdate(
    { _id: toId(id) },
    { $set: { ...fields, updatedAt: new Date() } },
    { returnDocument: "after" },
  );
}

export function listUsersFromDB({ filter, skip, limit }) {
  return usersCollection()
    .find(filter, {
      projection: {
        _id: 1,
        name: 1,
        email: 1,
        image: 1,
        role: 1,
        sellerStatus: 1,
        businessName: 1,
        phone: 1,
        address: 1,
        isBanned: 1,
        createdAt: 1,
        updatedAt: 1,
      },
    })
    .sort({ createdAt: -1 })
    .skip(skip)
    .limit(limit)
    .toArray();
}

export function countUsersInDB(filter) {
  return usersCollection().countDocuments(filter);
}

export function getSellerRatingFromDB(sellerId) {
  return collection("reviews")
    .aggregate([
      { $match: { sellerId: toId(sellerId) } },
      {
        $group: {
          _id: "$sellerId",
          average: { $avg: "$rating" },
          count: { $sum: 1 },
        },
      },
    ])
    .next();
}

export function countListingsBySellerFromDB(sellerId, statuses) {
  return collection("listings").countDocuments({
    sellerId: toId(sellerId),
    ...(statuses ? { status: { $in: statuses } } : {}),
  });
}
