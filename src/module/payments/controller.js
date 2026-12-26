import {
  findPaidPaymentForOrder,
  findPaymentById,
  findPaymentBySessionId,
  insertPayment,
  paymentsCollection,
  queryPayments,
  serializePayment,
  serializePaymentWithRelations,
} from "./model.js";
import {
  createCheckoutSession,
  createRefund,
  getCheckoutSession,
  stripeRequest,
} from "../../utils/stripe.js";
import {
  CURRENCY,
  ORDER_PAYMENT_STATUSES,
  PAYMENT_STATUSES,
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
import { ordersCollection } from "../orders/model.js";
import { serializeOrder } from "../orders/controller.js";
import { listingsCollection, findRawListingById } from "../listings/model.js";

function frontendUrl() {
  return (process.env.FRONTEND_URL || process.env.CLIENT_URL || "http://localhost:3000")
    .split(",")[0]
    .trim()
    .replace(/\/+$/, "");
}

function paymentIntentIdOf(session) {
  if (typeof session?.payment_intent === "string") return session.payment_intent;
  if (session?.payment_intent && typeof session.payment_intent.id === "string") {
    return session.payment_intent.id;
  }
  return null;
}

function parseDateParam(value, label) {
  const raw = cleanString(value, 40);
  if (!raw) return null;
  const date = new Date(raw);
  if (Number.isNaN(date.getTime())) throw httpError(400, `${label} must be a valid date`);
  return date;
}

async function attachOrderAndNotify({
  order,
  payment,
  session,
  alreadyVerified = false,
}) {
  const now = new Date();
  const paymentIntent = paymentIntentIdOf(session);
  const transactionId = paymentIntent || session.id;

  const paidPayment = await paymentsCollection().findOneAndUpdate(
    { _id: payment._id, status: { $in: ["pending", "failed"] } },
    {
      $set: {
        status: "paid",
        transactionId,
        stripePaymentIntentId: paymentIntent,
        paidAt: now,
        amountReceived: Number(session.amount_total) || 0,
        currency: CURRENCY,
        updatedAt: now,
      },
    },
    { returnDocument: "after" },
  );

  if (!paidPayment) {
    const freshPayment = await findPaymentById(payment._id);
    if (freshPayment?.status === "paid") {
      // Another request already recorded this payment; keep going to the order claim,
      // which is idempotent for the same payment id.
      return finalizeOrderClaim({
        order,
        payment: freshPayment,
        session,
        alreadyVerified: true,
      });
    }
    throw httpError(409, "This payment can no longer be verified. Please check the order status.");
  }

  return finalizeOrderClaim({ order, payment: paidPayment, session, alreadyVerified });
}

async function finalizeOrderClaim({ order, payment, session, alreadyVerified }) {
  const now = new Date();
  const transactionId = payment.transactionId;

  const claimedOrder = await ordersCollection().findOneAndUpdate(
    { _id: order._id, status: "pending", paymentStatus: "unpaid" },
    {
      $set: {
        status: "confirmed",
        paymentStatus: "paid",
        paymentId: payment._id,
        transactionId,
        paidAt: now,
        updatedAt: now,
      },
      $push: {
        statusHistory: {
          status: "confirmed",
          note: "Payment verified via Stripe",
          at: now,
          by: order.buyerId,
        },
      },
    },
    { returnDocument: "after" },
  );

  if (!claimedOrder) {
    const freshOrder = await ordersCollection().findOne({ _id: order._id });
    if (
      freshOrder?.paymentStatus === "paid" &&
      String(freshOrder.paymentId) === String(payment._id)
    ) {
      return {
        order: freshOrder,
        payment,
        alreadyVerified: true,
      };
    }
    // The order was cancelled or paid elsewhere while this payment was captured.
    await refundCapturedPayment({
      payment,
      session,
      order: freshOrder || order,
      reason: "Order was not payable when the payment was verified",
    });
    throw httpError(
      409,
      "This order is no longer payable. The payment has been refunded automatically.",
      "ORDER_NOT_PAYABLE",
    );
  }

  // Mark the listing as sold.
  await listingsCollection().updateOne(
    { _id: order.listingId },
    { $set: { status: "sold", soldAt: now, soldTo: order.buyerId, updatedAt: now } },
  );

  // Any other still-pending checkout attempts for this order are now stale.
  await paymentsCollection().updateMany(
    { orderId: order._id, _id: { $ne: payment._id }, status: "pending" },
    { $set: { status: "failed", failureReason: "Order paid via another checkout session", updatedAt: now } },
  );

  const title = order.listingSnapshot?.title || "your item";

  await Promise.all([
    notify(
      order.sellerId,
      "payment_received",
      "Payment received - order confirmed",
      `Payment for order ${order.orderNumber} ("${title}") was verified. Please prepare the item for shipping.`,
      order._id,
    ),
    notify(
      order.buyerId,
      "payment_verified",
      "Payment successful",
      `Your payment for "${title}" was verified. Order ${order.orderNumber} is confirmed and the seller has been notified.`,
      order._id,
    ),
  ]);

  return { order: claimedOrder, payment, alreadyVerified };
}

/**
 * Refunds a captured payment that must not stay charged (duplicate or no longer
 * payable order). Marks the payment as refunded when Stripe confirms it.
 */
async function refundCapturedPayment({ payment, session, order, reason }) {
  const paymentIntent = paymentIntentIdOf(session);
  if (!paymentIntent) {
    await paymentsCollection().updateOne(
      { _id: payment._id },
      {
        $set: {
          status: "failed",
          failureReason: `${reason} (no payment intent to refund)`,
          updatedAt: new Date(),
        },
      },
    );
    return null;
  }

  const refund = await stripeRequest("/refunds", {
    method: "POST",
    params: {
      payment_intent: paymentIntent,
      metadata: {
        orderId: String(order._id),
        reason: "duplicate_or_unpayable_order",
      },
    },
    idempotencyKey: `bechedaw-auto-refund-${session.id}`,
  });

  const now = new Date();
  const refunded =
    refund?.status === "succeeded" || refund?.status === "pending";
  await paymentsCollection().updateOne(
    { _id: payment._id },
    {
      $set: {
        status: refunded ? "refunded" : "failed",
        transactionId: payment.transactionId || paymentIntent,
        stripePaymentIntentId: paymentIntent,
        refundId: refund?.id || null,
        refundedAt: refunded ? now : null,
        refundReason: reason,
        refundAmount: refunded ? Number(refund.amount) || null : null,
        failureReason: refunded ? "" : `Refund failed with status "${refund?.status}"`,
        updatedAt: now,
      },
    },
  );
  return refund;
}

export async function createPaymentSession(req, res) {
  if (req.user.role === "admin") {
    throw httpError(403, "Admin accounts cannot make purchases");
  }
  const orderId = cleanString(req.body?.orderId, 24);
  if (!validId(orderId)) throw httpError(400, "A valid order ID is required");

  const order = await ordersCollection().findOne({ _id: toId(orderId) });
  if (!order) throw httpError(404, "Order not found");
  if (String(order.buyerId) !== req.user.id) {
    throw httpError(403, "You can only pay for your own orders");
  }
  if (order.paymentStatus === "paid") {
    throw httpError(409, "This order has already been paid", "ALREADY_PAID");
  }
  if (order.paymentStatus === "refunded") {
    throw httpError(409, "This order has already been refunded", "ALREADY_REFUNDED");
  }
  if (order.status !== "pending") {
    throw httpError(409, `Order cannot be paid from status "${order.status}"`);
  }

  const listing = await findRawListingById(order.listingId);
  if (!listing) throw httpError(404, "The listing for this order no longer exists");

  const amount = Number(order.amount);
  const unitAmount = Math.round(amount * 100);
  if (!Number.isFinite(unitAmount) || unitAmount < 1) {
    throw httpError(400, "Order amount is invalid for payment");
  }

  const baseUrl = frontendUrl();
  const title = order.listingSnapshot?.title || listing.title || "Bechedaw item";
  const checkoutParams = {
    mode: "payment",
    // Stripe API 2026-09-30.endive removed `payment_method_types` from Checkout
    // Session creation; `allowed_payment_method_types` limits dynamic methods to card.
    allowed_payment_method_types: ["card"],
    line_items: [
      {
        price_data: {
          currency: CURRENCY,
          unit_amount: unitAmount,
          product_data: {
            name: `Bechedaw: ${String(title).slice(0, 110)}`,
            description: `Order ${order.orderNumber}`,
          },
        },
        quantity: 1,
      },
    ],
    client_reference_id: req.user.id,
    metadata: {
      purpose: "bechedaw_order",
      orderId: orderId,
      buyerId: req.user.id,
    },
    payment_intent_data: {
      metadata: {
        purpose: "bechedaw_order",
        orderId: orderId,
        buyerId: req.user.id,
      },
    },
    success_url: `${baseUrl}/payment/success?session_id={CHECKOUT_SESSION_ID}`,
    cancel_url: `${baseUrl}/payment/cancel?orderId=${orderId}`,
    expires_at: Math.floor(Date.now() / 1000) + 3600,
  };
  if (req.user.email) checkoutParams.customer_email = req.user.email;

  const session = await createCheckoutSession(
    checkoutParams,
    `bechedaw-checkout-${orderId}-${Date.now()}`,
  );
  if (!session?.id || !session?.url) {
    throw httpError(502, "Stripe did not return a checkout session", "STRIPE_ERROR");
  }

  const now = new Date();
  // Older pending attempts for this order are superseded by this new session.
  await paymentsCollection().updateMany(
    { orderId: order._id, status: "pending" },
    { $set: { status: "failed", failureReason: "Superseded by a newer checkout session", updatedAt: now } },
  );

  const doc = {
    orderId: order._id,
    orderNumber: order.orderNumber,
    listingId: order.listingId,
    listingTitle: title,
    buyerId: order.buyerId,
    sellerId: order.sellerId,
    amount,
    currency: CURRENCY,
    amountSmallestUnit: unitAmount,
    provider: "stripe",
    method: "card",
    status: "pending",
    sessionId: session.id,
    sessionUrl: session.url,
    transactionId: null,
    stripePaymentIntentId: null,
    createdAt: now,
    updatedAt: now,
  };

  let result;
  try {
    result = await insertPayment(doc);
  } catch (error) {
    if (error?.code === 11000) {
      throw httpError(409, "A payment session for this order already exists. Please refresh and try again.");
    }
    throw error;
  }

  res.status(201).json({
    success: true,
    message: "Checkout session created",
    data: {
      payment: serializePayment({ ...doc, _id: result.insertedId }),
      sessionId: session.id,
      sessionUrl: session.url,
      orderId,
    },
  });
}

export async function verifyPayment(req, res) {
  const sessionId = cleanString(req.body?.sessionId, 255);
  if (!sessionId || !sessionId.startsWith("cs_")) {
    throw httpError(400, "A valid Stripe checkout session ID is required");
  }

  const payment = await findPaymentBySessionId(sessionId);
  if (!payment) throw httpError(404, "Checkout session not found");
  const isOwner = String(payment.buyerId) === req.user.id;
  if (!isOwner && req.user.role !== "admin") {
    throw httpError(403, "You can only verify your own payments");
  }

  const order = await ordersCollection().findOne({ _id: payment.orderId });
  if (!order) throw httpError(404, "Order not found for this payment");

  // Idempotent fast-path: this exact payment was already verified.
  if (payment.status === "paid") {
    return res.json({
      success: true,
      message: "Payment already verified",
      data: {
        order: serializeOrder(order),
        payment: serializePayment(payment),
        alreadyVerified: true,
        refunded: false,
      },
    });
  }
  if (payment.status === "refunded") {
    return res.json({
      success: true,
      message: "This payment was refunded",
      data: {
        order: serializeOrder(order),
        payment: serializePayment(payment),
        alreadyVerified: true,
        refunded: true,
      },
    });
  }

  // Always confirm the truth directly with Stripe server-side (no webhooks).
  const session = await getCheckoutSession(sessionId);

  if (session?.status === "expired") {
    await paymentsCollection().updateOne(
      { _id: payment._id, status: { $in: ["pending", "failed"] } },
      { $set: { status: "failed", failureReason: "Checkout session expired", updatedAt: new Date() } },
    );
    throw httpError(400, "This checkout session has expired. Please start a new payment.", "SESSION_EXPIRED");
  }

  if (session?.status !== "complete" || session?.payment_status !== "paid") {
    throw httpError(400, "Payment has not been completed yet", "PAYMENT_NOT_COMPLETED");
  }

  const meta = session.metadata || {};
  if (
    meta.purpose !== "bechedaw_order" ||
    meta.orderId !== String(order._id) ||
    meta.buyerId !== String(order.buyerId) ||
    session.client_reference_id !== String(order.buyerId)
  ) {
    throw httpError(400, "Payment session does not belong to this order", "PAYMENT_MISMATCH");
  }

  const expectedAmount = Math.round(Number(order.amount) * 100);
  if (
    session.amount_total !== expectedAmount ||
    String(session.currency || "").toLowerCase() !== CURRENCY
  ) {
    throw httpError(
      400,
      "Payment amount or currency does not match the order total",
      "PAYMENT_MISMATCH",
    );
  }

  // Another payment may have already settled this order.
  if (order.paymentStatus === "paid" && String(order.paymentId) !== String(payment._id)) {
    const refund = await refundCapturedPayment({
      payment,
      session,
      order,
      reason: "Duplicate payment for an already paid order",
    });
    if (refund && (refund.status === "succeeded" || refund.status === "pending")) {
      throw httpError(
        409,
        "This order was already paid through another checkout session. Your duplicate payment has been refunded.",
        "DUPLICATE_PAYMENT_REFUNDED",
      );
    }
    throw httpError(
      409,
      "This order was already paid through another checkout session. Please contact support about the duplicate charge.",
      "DUPLICATE_PAYMENT",
    );
  }

  if (order.paymentStatus === "refunded") {
    throw httpError(409, "This order has already been refunded", "ALREADY_REFUNDED");
  }

  if (order.status !== "pending") {
    const refund = await refundCapturedPayment({
      payment,
      session,
      order,
      reason: `Order was "${order.status}" when payment completed`,
    });
    if (refund && (refund.status === "succeeded" || refund.status === "pending")) {
      throw httpError(
        409,
        "This order is no longer payable. Your payment has been refunded automatically.",
        "ORDER_NOT_PAYABLE",
      );
    }
    throw httpError(
      409,
      "This order is no longer payable. Please contact support.",
      "ORDER_NOT_PAYABLE",
    );
  }

  let result;
  try {
    result = await attachOrderAndNotify({
      order,
      payment,
      session,
      alreadyVerified: false,
    });
  } catch (error) {
    if (error?.code === 11000) {
      // A concurrent request won the unique paid-payment slot for this order.
      const freshOrder = await ordersCollection().findOne({ _id: order._id });
      const winning = await findPaidPaymentForOrder(order._id);
      if (winning && String(winning._id) === String(payment._id)) {
        result = { order: freshOrder, payment: winning, alreadyVerified: true };
      } else if (freshOrder?.paymentStatus === "paid") {
        const refund = await refundCapturedPayment({
          payment,
          session,
          order: freshOrder,
          reason: "Duplicate payment for an already paid order",
        });
        if (refund && (refund.status === "succeeded" || refund.status === "pending")) {
          throw httpError(
            409,
            "This order was already paid through another checkout session. Your duplicate payment has been refunded.",
            "DUPLICATE_PAYMENT_REFUNDED",
          );
        }
        throw httpError(
          409,
          "This order was already paid through another checkout session.",
          "DUPLICATE_PAYMENT",
        );
      } else {
        throw error;
      }
    } else {
      throw error;
    }
  }

  res.json({
    success: true,
    message: result.alreadyVerified
      ? "Payment already verified"
      : "Payment verified successfully",
    data: {
      order: serializeOrder(result.order),
      payment: serializePayment(result.payment),
      alreadyVerified: result.alreadyVerified === true,
      refunded: false,
    },
  });
}

export async function getPaymentById(req, res) {
  const { id } = req.params;
  if (!validId(id)) throw httpError(400, "Invalid payment ID");
  const payment = await findPaymentById(id);
  if (!payment) throw httpError(404, "Payment not found");

  const isOwner = String(payment.buyerId) === req.user.id;
  if (!isOwner && req.user.role !== "admin") {
    throw httpError(403, "You do not have access to this payment");
  }
  const [buyer, seller, order] = await Promise.all([
    collectionUser(payment.buyerId),
    collectionUser(payment.sellerId),
    ordersCollection().findOne({ _id: payment.orderId }),
  ]);
  res.json({
    success: true,
    data: serializePaymentWithRelations({ ...payment, buyer, seller, order }),
  });
}

async function collectionUser(id) {
  if (!id) return null;
  const { collection } = await import("../../config/db.js");
  return collection("user").findOne({ _id: id });
}

export async function myPayments(req, res) {
  const { page, limit, skip } = pagination(req.query, { defaultLimit: 10, maxLimit: 50 });
  const filter = { buyerId: toId(req.user.id) };
  const status = cleanString(req.query.status, 20);
  if (status) {
    if (!PAYMENT_STATUSES.includes(status)) throw httpError(400, "Invalid payment status filter");
    filter.status = status;
  }
  const { items, total } = await queryPayments({ filter, skip, limit });
  res.json(paged(items.map(serializePaymentWithRelations), total, page, limit));
}

export async function adminListPayments(req, res) {
  const { page, limit, skip } = pagination(req.query, { defaultLimit: 10, maxLimit: 50 });
  const filter = {};

  const status = cleanString(req.query.status, 20);
  if (status) {
    if (!PAYMENT_STATUSES.includes(status)) throw httpError(400, "Invalid payment status filter");
    filter.status = status;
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
      { transactionId: regex },
      { sessionId: regex },
      { orderNumber: regex },
      { listingTitle: regex },
    ];
  }

  const { items, total } = await queryPayments({ filter, skip, limit });
  res.json(paged(items.map(serializePaymentWithRelations), total, page, limit));
}

export async function refundPayment(req, res) {
  const orderId = cleanString(req.body?.orderId, 24);
  if (!validId(orderId)) throw httpError(400, "A valid order ID is required");
  const reason = cleanString(req.body?.reason, 300) || "Refunded by administrator";

  const order = await ordersCollection().findOne({ _id: toId(orderId) });
  if (!order) throw httpError(404, "Order not found");

  if (order.paymentStatus === "refunded" || order.status === "refunded") {
    throw httpError(409, "This order has already been refunded", "ALREADY_REFUNDED");
  }
  if (order.paymentStatus !== "paid") {
    throw httpError(409, "Only paid orders can be refunded", "NOT_PAID");
  }

  const payment = order.paymentId
    ? await findPaymentById(order.paymentId)
    : await findPaidPaymentForOrder(order._id);
  if (!payment || payment.status !== "paid") {
    throw httpError(404, "No paid payment record was found for this order");
  }
  if (!payment.stripePaymentIntentId) {
    throw httpError(409, "This payment has no Stripe payment intent and cannot be refunded automatically");
  }

  const refund = await createRefund(payment.stripePaymentIntentId, orderId);
  if (refund?.status !== "succeeded") {
    throw httpError(
      502,
      `Stripe refund status is "${refund?.status || "unknown"}" and not yet confirmed as succeeded. Please retry shortly.`,
      "REFUND_NOT_SUCCEEDED",
    );
  }

  const now = new Date();
  const refundReason = reason;
  const updatedPayment = await paymentsCollection().findOneAndUpdate(
    { _id: payment._id, status: "paid" },
    {
      $set: {
        status: "refunded",
        refundId: refund.id,
        refundedAt: now,
        refundReason,
        refundAmount: Number(refund.amount) || Math.round(Number(payment.amount) * 100),
        updatedAt: now,
      },
    },
    { returnDocument: "after" },
  );
  if (!updatedPayment) {
    throw httpError(409, "This payment has already been refunded", "ALREADY_REFUNDED");
  }

  const wasDelivered = order.status === "delivered";
  const updatedOrder = await ordersCollection().findOneAndUpdate(
    { _id: order._id },
    {
      $set: {
        status: "refunded",
        paymentStatus: "refunded",
        active: false,
        refundedAt: now,
        refundId: refund.id,
        refundReason,
        updatedAt: now,
      },
      $push: {
        statusHistory: {
          status: "refunded",
          note: `Refunded via Stripe: ${refundReason}`,
          at: now,
          by: toId(req.user.id),
        },
      },
    },
    { returnDocument: "after" },
  );

  let relisted = false;
  if (!wasDelivered) {
    const listing = await findRawListingById(order.listingId);
    if (listing && listing.status === "sold") {
      await listingsCollection().updateOne(
        { _id: listing._id, status: "sold" },
        {
          $set: { status: "approved", updatedAt: now },
          $unset: { soldAt: "", soldTo: "" },
        },
      );
      relisted = true;
    }
  }

  const title = order.listingSnapshot?.title || "your item";
  await Promise.all([
    notify(
      order.buyerId,
      "payment_refunded",
      "Refund processed",
      `Your payment of BDT ${Number(payment.amount).toLocaleString("en-US")} for order ${order.orderNumber} ("${title}") was refunded via Stripe.`,
      order._id,
    ),
    notify(
      order.sellerId,
      "order_refunded",
      "Order refunded",
      `Order ${order.orderNumber} ("${title}") was refunded to the buyer by an administrator.${relisted ? " The listing is live again." : ""}`,
      order._id,
    ),
  ]);

  res.json({
    success: true,
    message: relisted
      ? "Refund processed and listing relisted"
      : "Refund processed",
    data: {
      order: serializeOrder(updatedOrder),
      payment: serializePayment(updatedPayment),
      refund: {
        id: refund.id,
        status: refund.status,
        amount: refund.amount,
        currency: refund.currency,
      },
      relisted,
    },
  });
}

export { ORDER_PAYMENT_STATUSES, frontendUrl, iso };
