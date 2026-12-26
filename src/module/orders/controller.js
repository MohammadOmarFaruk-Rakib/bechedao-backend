import crypto from "node:crypto";
import {
  countActiveOrderForListing,
  findOrderById,
  insertOrder,
  ordersCollection,
  queryOrders,
  updateOrderById,
} from "./model.js";
import { collection } from "../../config/db.js";
import {
  CURRENCY,
  ORDER_PAYMENT_STATUSES,
  ORDER_STATUSES,
  PUBLIC_LISTING_STATUSES,
} from "../../config/constants.js";
import {
  cleanString,
  escapeRegex,
  httpError,
  iso,
  paged,
  pagination,
  toId,
  validId,
} from "../../utils/helpers.js";
import { notify } from "../../utils/notifications.js";
import { findRawListingById } from "../listings/model.js";

export function serializeOrder(doc) {
  if (!doc) return null;
  return {
    id: String(doc._id),
    orderNumber: doc.orderNumber || "",
    listingId: doc.listingId ? String(doc.listingId) : null,
    listing: doc.listingSnapshot || null,
    buyerId: doc.buyerId ? String(doc.buyerId) : null,
    buyer: doc.buyerSnapshot || null,
    sellerId: doc.sellerId ? String(doc.sellerId) : null,
    seller: doc.sellerSnapshot || null,
    amount: Number(doc.amount) || 0,
    currency: doc.currency || CURRENCY,
    status: doc.status || "pending",
    paymentStatus: doc.paymentStatus || "unpaid",
    active: doc.active !== false,
    paymentId: doc.paymentId ? String(doc.paymentId) : null,
    transactionId: doc.transactionId || null,
    statusHistory: Array.isArray(doc.statusHistory)
      ? doc.statusHistory.map((entry) => ({
          status: entry.status,
          note: entry.note || "",
          at: iso(entry.at),
        }))
      : [],
    cancelReason: doc.cancelReason || "",
    refundReason: doc.refundReason || "",
    createdAt: iso(doc.createdAt),
    updatedAt: iso(doc.updatedAt),
    paidAt: iso(doc.paidAt),
    shippedAt: iso(doc.shippedAt),
    deliveredAt: iso(doc.deliveredAt),
    cancelledAt: iso(doc.cancelledAt),
    refundedAt: iso(doc.refundedAt),
  };
}

function orderNumber() {
  const stamp = Date.now().toString(36).toUpperCase();
  const suffix = crypto.randomBytes(2).toString("hex").toUpperCase();
  return `BCH-${stamp}-${suffix}`;
}

function historyEntry(status, note, byId) {
  return { status, note, at: new Date(), by: byId ? toId(byId) : null };
}

function parseDateParam(value, label) {
  const raw = cleanString(value, 40);
  if (!raw) return null;
  const date = new Date(raw);
  if (Number.isNaN(date.getTime())) throw httpError(400, `${label} must be a valid date`);
  return date;
}

function isParticipant(order, user) {
  return (
    String(order.buyerId) === user.id ||
    String(order.sellerId) === user.id ||
    user.role === "admin"
  );
}

export async function createOrder(req, res) {
  if (req.user.role === "admin") {
    throw httpError(403, "Admin accounts cannot place orders");
  }
  const listingId = cleanString(req.body?.listingId, 24);
  if (!validId(listingId)) throw httpError(400, "A valid listing ID is required");

  const listing = await findRawListingById(listingId);
  if (!listing) throw httpError(404, "Listing not found");
  if (!PUBLIC_LISTING_STATUSES.includes(listing.status)) {
    throw httpError(409, "This listing is not available for purchase");
  }
  if (String(listing.sellerId) === req.user.id) {
    throw httpError(400, "You cannot buy your own listing");
  }

  const existingActive = await countActiveOrderForListing(listingId);
  if (existingActive > 0) {
    throw httpError(409, "This listing already has an active order", "LISTING_RESERVED");
  }

  const seller = await collection("user").findOne({ _id: listing.sellerId });
  const category = listing.categoryId
    ? await collection("categories").findOne({ _id: listing.categoryId })
    : null;

  const now = new Date();
  const doc = {
    orderNumber: orderNumber(),
    listingId: listing._id,
    listingSnapshot: {
      title: listing.title,
      price: Number(listing.price) || 0,
      image: Array.isArray(listing.images) ? listing.images[0] || "" : "",
      condition: listing.condition || "used",
      location: listing.location || "",
      categoryName: category?.name || "",
    },
    buyerId: toId(req.user.id),
    buyerSnapshot: {
      name: req.user.name || "",
      email: req.user.email || "",
      phone: req.user.phone || "",
      address: req.user.address || "",
    },
    sellerId: listing.sellerId,
    sellerSnapshot: {
      name: seller?.name || "",
      email: seller?.email || "",
      businessName: seller?.businessName || "",
    },
    amount: Number(listing.price) || 0,
    currency: CURRENCY,
    status: "pending",
    paymentStatus: "unpaid",
    active: true,
    paymentId: null,
    transactionId: null,
    statusHistory: [historyEntry("pending", "Order placed, awaiting payment", req.user.id)],
    cancelReason: "",
    refundReason: "",
    createdAt: now,
    updatedAt: now,
  };

  let result;
  try {
    result = await insertOrder(doc);
  } catch (error) {
    if (error?.code === 11000) {
      throw httpError(409, "This listing already has an active order", "LISTING_RESERVED");
    }
    throw error;
  }

  await notify(
    listing.sellerId,
    "order_placed",
    "New order received",
    `${req.user.name || "A buyer"} placed order ${doc.orderNumber} for "${listing.title}". It will be confirmed once payment is verified.`,
    result.insertedId,
  );

  res.status(201).json({
    success: true,
    message: "Order created. Complete payment to confirm it.",
    data: serializeOrder({ ...doc, _id: result.insertedId }),
  });
}

async function attachPaymentSummary(orders) {
  const ids = orders.map((order) => order._id);
  if (ids.length === 0) return orders;
  const payments = await collection("payments")
    .find(
      { orderId: { $in: ids } },
      {
        projection: {
          orderId: 1,
          status: 1,
          transactionId: 1,
          sessionUrl: 1,
          amount: 1,
          createdAt: 1,
        },
      },
    )
    .sort({ createdAt: -1 })
    .toArray();

  const byOrder = new Map();
  for (const payment of payments) {
    const key = String(payment.orderId);
    if (!byOrder.has(key)) byOrder.set(key, payment);
  }

  return orders.map((order) => {
    const latest = byOrder.get(String(order._id));
    return {
      ...order,
      latestPayment: latest
        ? {
            id: String(latest._id),
            status: latest.status,
            transactionId: latest.transactionId || null,
            sessionUrl: latest.sessionUrl || "",
            amount: Number(latest.amount) || 0,
            createdAt: iso(latest.createdAt),
          }
        : null,
    };
  });
}

async function listOrdersFor(req, res, baseFilter) {
  const { page, limit, skip } = pagination(req.query, { defaultLimit: 10, maxLimit: 50 });
  const filter = { ...baseFilter };

  const status = cleanString(req.query.status, 20);
  if (status) {
    if (!ORDER_STATUSES.includes(status)) throw httpError(400, "Invalid order status filter");
    filter.status = status;
  }

  const search = cleanString(req.query.search, 100);
  if (search) {
    const regex = new RegExp(escapeRegex(search), "i");
    filter.$or = [
      { orderNumber: regex },
      { "listingSnapshot.title": regex },
      { "buyerSnapshot.name": regex },
      { "sellerSnapshot.name": regex },
    ];
  }

  const { items, total } = await queryOrders({ filter, skip, limit });
  const withPayments = await attachPaymentSummary(items);
  res.json(paged(withPayments.map(serializeOrder), total, page, limit));
}

export async function myPurchases(req, res) {
  return listOrdersFor(req, res, { buyerId: toId(req.user.id) });
}

export async function mySales(req, res) {
  return listOrdersFor(req, res, { sellerId: toId(req.user.id) });
}

export async function getOrderById(req, res) {
  const { id } = req.params;
  if (!validId(id)) throw httpError(400, "Invalid order ID");
  const order = await findOrderById(id);
  if (!order) throw httpError(404, "Order not found");
  if (!isParticipant(order, req.user)) {
    throw httpError(403, "You do not have access to this order");
  }

  const [payment, review] = await Promise.all([
    collection("payments").findOne(
      order.paymentId
        ? { _id: order.paymentId }
        : { orderId: order._id, status: { $in: ["paid", "refunded"] } },
      {
        projection: {
          status: 1,
          transactionId: 1,
          amount: 1,
          currency: 1,
          paidAt: 1,
          refundedAt: 1,
          sessionUrl: 1,
          sessionId: 1,
          createdAt: 1,
        },
      },
    ),
    collection("reviews").findOne({ orderId: order._id }),
  ]);

  res.json({
    success: true,
    data: {
      ...serializeOrder(order),
      payment: payment
        ? {
            id: String(payment._id),
            status: payment.status,
            transactionId: payment.transactionId || null,
            amount: Number(payment.amount) || 0,
            currency: payment.currency || CURRENCY,
            paidAt: iso(payment.paidAt),
            refundedAt: iso(payment.refundedAt),
            sessionId: payment.status === "pending" ? payment.sessionId : undefined,
            sessionUrl: payment.status === "pending" ? payment.sessionUrl : undefined,
            createdAt: iso(payment.createdAt),
          }
        : null,
      review: review
        ? {
            id: String(review._id),
            rating: review.rating,
            comment: review.comment || "",
            createdAt: iso(review.createdAt),
          }
        : null,
    },
  });
}

export async function confirmOrder(req, res) {
  const { id } = req.params;
  if (!validId(id)) throw httpError(400, "Invalid order ID");
  const order = await findOrderById(id);
  if (!order) throw httpError(404, "Order not found");
  if (String(order.sellerId) !== req.user.id) {
    throw httpError(403, "Only the seller of this order can confirm it");
  }
  if (order.status !== "pending") {
    throw httpError(409, `Order cannot be confirmed from status "${order.status}"`);
  }
  if (order.paymentStatus !== "paid") {
    throw httpError(409, "Payment has not been verified for this order yet");
  }

  const updated = await updateOrderById(
    id,
    { status: "confirmed", confirmedAt: new Date() },
    { $push: { statusHistory: historyEntry("confirmed", "Order confirmed by seller", req.user.id) } },
  );
  await notify(
    order.buyerId,
    "order_confirmed",
    "Order confirmed",
    `Your order ${order.orderNumber} has been confirmed by the seller.`,
    order._id,
  );
  res.json({ success: true, message: "Order confirmed", data: serializeOrder(updated) });
}

export async function shipOrder(req, res) {
  const { id } = req.params;
  if (!validId(id)) throw httpError(400, "Invalid order ID");
  const order = await findOrderById(id);
  if (!order) throw httpError(404, "Order not found");
  if (String(order.sellerId) !== req.user.id) {
    throw httpError(403, "Only the seller of this order can mark it as shipped");
  }
  if (order.status !== "confirmed") {
    throw httpError(409, `Only confirmed orders can be shipped (current status: "${order.status}")`);
  }

  const updated = await updateOrderById(
    id,
    { status: "shipped", shippedAt: new Date() },
    { $push: { statusHistory: historyEntry("shipped", "Order shipped by seller", req.user.id) } },
  );
  await notify(
    order.buyerId,
    "order_shipped",
    "Order shipped",
    `Your order ${order.orderNumber} for "${order.listingSnapshot?.title || "your item"}" is on its way. Mark it as delivered once you receive it.`,
    order._id,
  );
  res.json({ success: true, message: "Order marked as shipped", data: serializeOrder(updated) });
}

export async function deliverOrder(req, res) {
  const { id } = req.params;
  if (!validId(id)) throw httpError(400, "Invalid order ID");
  const order = await findOrderById(id);
  if (!order) throw httpError(404, "Order not found");
  if (String(order.buyerId) !== req.user.id) {
    throw httpError(403, "Only the buyer of this order can confirm delivery");
  }
  if (order.status !== "shipped") {
    throw httpError(409, `Only shipped orders can be marked delivered (current status: "${order.status}")`);
  }

  const updated = await updateOrderById(
    id,
    { status: "delivered", deliveredAt: new Date(), active: false },
    { $push: { statusHistory: historyEntry("delivered", "Delivery confirmed by buyer", req.user.id) } },
  );
  await notify(
    order.sellerId,
    "order_delivered",
    "Order delivered",
    `Order ${order.orderNumber} was marked as delivered by the buyer. The buyer can now leave a review.`,
    order._id,
  );
  res.json({ success: true, message: "Order marked as delivered", data: serializeOrder(updated) });
}

export async function cancelOrder(req, res) {
  const { id } = req.params;
  if (!validId(id)) throw httpError(400, "Invalid order ID");
  const order = await findOrderById(id);
  if (!order) throw httpError(404, "Order not found");

  const isBuyer = String(order.buyerId) === req.user.id;
  const isAdmin = req.user.role === "admin";
  if (!isBuyer && !isAdmin) {
    throw httpError(403, "You do not have permission to cancel this order");
  }

  if (order.paymentStatus !== "unpaid") {
    throw httpError(409, "Paid orders cannot be cancelled. Please request a refund from an administrator.");
  }
  if (order.status !== "pending") {
    throw httpError(409, `Order cannot be cancelled from status "${order.status}"`);
  }

  const reason = cleanString(req.body?.reason, 300) || (isAdmin ? "Cancelled by administrator" : "Cancelled by buyer");
  const updated = await updateOrderById(
    id,
    { status: "cancelled", active: false, cancelledAt: new Date(), cancelReason: reason },
    { $push: { statusHistory: historyEntry("cancelled", reason, req.user.id) } },
  );

  await notify(
    order.sellerId,
    "order_cancelled",
    "Order cancelled",
    `Order ${order.orderNumber} was cancelled. Reason: ${reason}`,
    order._id,
  );

  res.json({ success: true, message: "Order cancelled", data: serializeOrder(updated) });
}

export async function adminListOrders(req, res) {
  const { page, limit, skip } = pagination(req.query, { defaultLimit: 10, maxLimit: 50 });
  const filter = {};

  const status = cleanString(req.query.status, 20);
  if (status) {
    if (!ORDER_STATUSES.includes(status)) throw httpError(400, "Invalid order status filter");
    filter.status = status;
  }

  const paymentStatus = cleanString(req.query.paymentStatus, 20);
  if (paymentStatus) {
    if (!ORDER_PAYMENT_STATUSES.includes(paymentStatus)) {
      throw httpError(400, "Invalid payment status filter");
    }
    filter.paymentStatus = paymentStatus;
  }

  const buyerId = cleanString(req.query.buyerId, 24);
  if (buyerId) {
    if (!validId(buyerId)) throw httpError(400, "Invalid buyer filter");
    filter.buyerId = toId(buyerId);
  }

  const sellerId = cleanString(req.query.sellerId, 24);
  if (sellerId) {
    if (!validId(sellerId)) throw httpError(400, "Invalid seller filter");
    filter.sellerId = toId(sellerId);
  }

  const from = parseDateParam(req.query.from, "From date");
  const to = parseDateParam(req.query.to, "To date");
  if (from || to) {
    filter.createdAt = {};
    if (from) filter.createdAt.$gte = from;
    if (to) {
      const end = new Date(to);
      end.setHours(23, 59, 59, 999);
      filter.createdAt.$lte = end;
    }
    if (from && to && from > to) throw httpError(400, "From date must be before to date");
  }

  const search = cleanString(req.query.search, 100);
  if (search) {
    const regex = new RegExp(escapeRegex(search), "i");
    filter.$or = [
      { orderNumber: regex },
      { "listingSnapshot.title": regex },
      { "buyerSnapshot.name": regex },
      { "buyerSnapshot.email": regex },
      { "sellerSnapshot.name": regex },
      { "sellerSnapshot.businessName": regex },
      { transactionId: regex },
    ];
  }

  const { items, total } = await queryOrders({ filter, skip, limit });
  const withPayments = await attachPaymentSummary(items);
  res.json(paged(withPayments.map(serializeOrder), total, page, limit));
}

/* ----------------------------- PDF receipt ------------------------------ */

function pdfEscape(text) {
  return String(text ?? "")
    .replace(/[^\x20-\x7E]/g, "?")
    .replace(/\\/g, "\\\\")
    .replace(/\(/g, "\\(")
    .replace(/\)/g, "\\)");
}

function formatMoney(amount) {
  return Number(amount || 0).toLocaleString("en-US", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
}

function formatDate(value) {
  if (!value) return "-";
  return new Date(value).toISOString().replace("T", " ").slice(0, 19) + " UTC";
}

export function buildReceiptPdf({ order, payment }) {
  const commands = [];
  let y = 800;
  const addLine = (text, { size = 11, bold = false, gap = 18 } = {}) => {
    commands.push(
      `BT /F${bold ? 2 : 1} ${size} Tf 1 0 0 1 50 ${y} Tm (${pdfEscape(text)}) Tj ET`,
    );
    y -= gap;
  };

  addLine("BECHEDAW.COM", { size: 22, bold: true, gap: 22 });
  addLine("Community Buy & Sell Marketplace - Payment Receipt", { size: 10, gap: 30 });
  addLine(`Order Number: ${order.orderNumber}`, { bold: true });
  addLine(`Order Date: ${formatDate(order.createdAt)}`);
  addLine(`Order Status: ${String(order.status || "").toUpperCase()}`);
  addLine(`Payment Status: ${String(payment.status || "").toUpperCase()}`, { gap: 28 });

  addLine("ITEM", { size: 12, bold: true });
  addLine(`Title: ${order.listingSnapshot?.title || "-"}`);
  addLine(`Condition: ${order.listingSnapshot?.condition || "-"}`);
  addLine(`Location: ${order.listingSnapshot?.location || "-"}`, { gap: 28 });

  addLine("PARTIES", { size: 12, bold: true });
  addLine(`Buyer: ${order.buyerSnapshot?.name || "-"} (${order.buyerSnapshot?.email || "-"})`);
  const sellerName = order.sellerSnapshot?.businessName
    ? `${order.sellerSnapshot.businessName} / ${order.sellerSnapshot.name || "-"}`
    : order.sellerSnapshot?.name || "-";
  addLine(`Seller: ${sellerName}`, { gap: 28 });

  addLine("PAYMENT", { size: 12, bold: true });
  addLine(`Amount Paid: BDT ${formatMoney(order.amount)}`, { bold: true });
  addLine(`Currency: BDT (Bangladeshi Taka)`);
  addLine(`Transaction ID: ${payment.transactionId || "-"}`);
  addLine(`Paid At: ${formatDate(payment.paidAt)}`);
  if (payment.status === "refunded") {
    addLine(`Refunded At: ${formatDate(payment.refundedAt)}`);
    addLine(`Refund ID: ${payment.refundId || "-"}`);
  }
  addLine("", { gap: 10 });
  addLine("This is a computer-generated receipt from Bechedaw.com.", { size: 9, gap: 14 });
  addLine("No signature is required.", { size: 9 });

  const stream = commands.join("\n");
  const objects = [
    "<< /Type /Catalog /Pages 2 0 R >>",
    "<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
    "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 4 0 R /F2 5 0 R >> >> /Contents 6 0 R >>",
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>",
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold >>",
    `<< /Length ${Buffer.byteLength(stream, "latin1")} >>\nstream\n${stream}\nendstream`,
  ];

  let pdf = "%PDF-1.4\n";
  const offsets = [0];
  objects.forEach((body, index) => {
    offsets.push(Buffer.byteLength(pdf, "latin1"));
    pdf += `${index + 1} 0 obj\n${body}\nendobj\n`;
  });
  const xrefOffset = Buffer.byteLength(pdf, "latin1");
  pdf += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  for (let i = 1; i <= objects.length; i += 1) {
    pdf += `${String(offsets[i]).padStart(10, "0")} 00000 n \n`;
  }
  pdf += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF\n`;
  return Buffer.from(pdf, "latin1");
}

export async function downloadReceipt(req, res) {
  const { id } = req.params;
  if (!validId(id)) throw httpError(400, "Invalid order ID");
  const order = await findOrderById(id);
  if (!order) throw httpError(404, "Order not found");

  const isBuyer = String(order.buyerId) === req.user.id;
  if (!isBuyer && req.user.role !== "admin") {
    throw httpError(403, "Receipts are available to the buyer and administrators only");
  }
  if (!["paid", "refunded"].includes(order.paymentStatus)) {
    throw httpError(409, "A receipt is available only after payment is verified");
  }

  const payment = await collection("payments").findOne(
    order.paymentId
      ? { _id: order.paymentId }
      : { orderId: order._id, status: { $in: ["paid", "refunded"] } },
  );
  if (!payment) throw httpError(404, "Payment record not found for this order");

  const pdf = buildReceiptPdf({ order, payment });
  res.setHeader("Content-Type", "application/pdf");
  res.setHeader(
    "Content-Disposition",
    `attachment; filename="bechedaw-receipt-${order.orderNumber}.pdf"`,
  );
  res.setHeader("Content-Length", String(pdf.length));
  res.end(pdf);
}

export { isParticipant, historyEntry };
