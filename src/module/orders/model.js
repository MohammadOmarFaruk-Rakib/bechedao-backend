import { collection } from "../../config/db.js";
import { toId } from "../../utils/helpers.js";

export function ordersCollection() {
  return collection("orders");
}

export function insertOrder(doc) {
  return ordersCollection().insertOne(doc);
}

export function findOrderById(id) {
  return ordersCollection().findOne({ _id: toId(id) });
}

export function findOrderRaw(filter) {
  return ordersCollection().findOne(filter);
}

export function updateOrderById(id, fields, extra = {}) {
  return ordersCollection().findOneAndUpdate(
    { _id: toId(id) },
    { $set: { ...fields, updatedAt: new Date() }, ...extra },
    { returnDocument: "after" },
  );
}

export function queryOrders({ filter, sort = { createdAt: -1, _id: -1 }, skip, limit }) {
  return ordersCollection()
    .aggregate([
      { $match: filter },
      { $sort: sort },
      {
        $facet: {
          items: [{ $skip: skip }, { $limit: limit }],
          total: [{ $count: "count" }],
        },
      },
    ])
    .toArray()
    .then(([result]) => ({
      items: result?.items || [],
      total: result?.total?.[0]?.count || 0,
    }));
}

export function countActiveOrderForListing(listingId) {
  return ordersCollection().countDocuments({ listingId: toId(listingId), active: true });
}

export function buildOrderFilter(query, base = {}) {
  const filter = { ...base };
  return filter;
}
