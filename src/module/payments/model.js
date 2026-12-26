import { collection } from "../../config/db.js";
import { CURRENCY } from "../../config/constants.js";
import { iso, toId } from "../../utils/helpers.js";

export function paymentsCollection() {
  return collection("payments");
}

export function serializePayment(doc) {
  if (!doc) return null;
  return {
    id: String(doc._id),
    orderId: doc.orderId ? String(doc.orderId) : null,
    orderNumber: doc.orderNumber || "",
    listingId: doc.listingId ? String(doc.listingId) : null,
    listingTitle: doc.listingTitle || "",
    buyerId: doc.buyerId ? String(doc.buyerId) : null,
    sellerId: doc.sellerId ? String(doc.sellerId) : null,
    amount: Number(doc.amount) || 0,
    currency: doc.currency || CURRENCY,
    amountSmallestUnit: Number(doc.amountSmallestUnit) || 0,
    provider: doc.provider || "stripe",
    method: doc.method || "card",
    status: doc.status || "pending",
    sessionId: doc.sessionId || null,
    sessionUrl: doc.status === "pending" ? doc.sessionUrl || "" : "",
    transactionId: doc.transactionId || null,
    paidAt: iso(doc.paidAt),
    refundId: doc.refundId || null,
    refundedAt: iso(doc.refundedAt),
    refundReason: doc.refundReason || "",
    refundAmount: doc.refundAmount !== undefined ? Number(doc.refundAmount) : null,
    createdAt: iso(doc.createdAt),
    updatedAt: iso(doc.updatedAt),
  };
}

export function serializePaymentWithRelations(doc) {
  const base = serializePayment(doc);
  if (!base) return null;
  return {
    ...base,
    buyer: doc.buyer
      ? {
          id: String(doc.buyer._id),
          name: doc.buyer.name || "",
          email: doc.buyer.email || "",
        }
      : null,
    seller: doc.seller
      ? {
          id: String(doc.seller._id),
          name: doc.seller.name || "",
          email: doc.seller.email || "",
          businessName: doc.seller.businessName || "",
        }
      : null,
    order: doc.order
      ? {
          id: String(doc.order._id),
          status: doc.order.status || "",
          paymentStatus: doc.order.paymentStatus || "",
          active: doc.order.active === true,
        }
      : null,
  };
}

export function findPaymentById(id) {
  return paymentsCollection().findOne({ _id: toId(id) });
}

export function findPaymentBySessionId(sessionId) {
  return paymentsCollection().findOne({ sessionId });
}

export function findPaidPaymentForOrder(orderId) {
  return paymentsCollection().findOne({ orderId: toId(orderId), status: "paid" });
}

export function insertPayment(doc) {
  return paymentsCollection().insertOne(doc);
}

export async function queryPayments({ filter, skip, limit }) {
  const [result] = await paymentsCollection()
    .aggregate([
      { $match: filter },
      { $sort: { createdAt: -1, _id: -1 } },
      {
        $facet: {
          items: [
            { $skip: skip },
            { $limit: limit },
            {
              $lookup: {
                from: "user",
                localField: "buyerId",
                foreignField: "_id",
                as: "buyer",
              },
            },
            { $unwind: { path: "$buyer", preserveNullAndEmptyArrays: true } },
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
                from: "orders",
                localField: "orderId",
                foreignField: "_id",
                as: "order",
              },
            },
            { $unwind: { path: "$order", preserveNullAndEmptyArrays: true } },
          ],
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
