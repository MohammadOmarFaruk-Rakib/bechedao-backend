import { MongoClient } from "mongodb";

/** Resolved lazily so environment variables loaded after import are respected. */
export function databaseName() {
  return process.env.MONGODB_DATABASE || process.env.MONGODB_DB || "bechedaw";
}

let client = null;
let db = null;
let connecting = null;

/**
 * Process-local MongoDB singleton. The connection promise is cached so that
 * concurrent requests share one MongoClient. A rejected attempt resets the
 * cache so a later request can recover with a fresh client.
 * Never close the client after individual requests.
 */
export async function connectDB() {
  if (db) return db;
  const uri = process.env.MONGODB_URI;
  if (!uri) throw new Error("MONGODB_URI is not configured");
  if (!connecting) {
    if (!client) {
      client = new MongoClient(uri, {
        maxPoolSize: 10,
        minPoolSize: 1,
        serverSelectionTimeoutMS: 10000,
        retryWrites: true,
      });
    }
    const currentClient = client;
    connecting = currentClient
      .connect()
      .then((connected) => {
        db = connected.db(databaseName());
        return db;
      })
      .catch((error) => {
        connecting = null;
        client = null;
        // Discard only the failed client so the next request can retry cleanly.
        currentClient.close().catch(() => {});
        throw error;
      });
  }
  return connecting;
}

export function getDB() {
  if (!db) throw new Error("MongoDB is not connected yet");
  return db;
}

export function collection(name) {
  return getDB().collection(name);
}

export async function ensureIndexes() {
  await Promise.all([
    collection("user").createIndex({ email: 1 }, { unique: true }),
    collection("user").createIndex({ role: 1, sellerStatus: 1 }),

    collection("categories").createIndex({ name: 1 }, { unique: true }),
    collection("categories").createIndex({ isActive: 1 }),

    collection("listings").createIndex({ status: 1, createdAt: -1 }),
    collection("listings").createIndex({ sellerId: 1, createdAt: -1 }),
    collection("listings").createIndex({ categoryId: 1, status: 1 }),
    collection("listings").createIndex({ price: 1 }),
    collection("listings").createIndex({ views: -1 }),
    collection("listings").createIndex({ isFeatured: 1, status: 1, createdAt: -1 }),
    collection("listings").createIndex(
      { title: "text", description: "text" },
      { name: "listing_text_search" },
    ),

    collection("orders").createIndex({ orderNumber: 1 }, { unique: true }),
    collection("orders").createIndex({ buyerId: 1, createdAt: -1 }),
    collection("orders").createIndex({ sellerId: 1, createdAt: -1 }),
    collection("orders").createIndex({ listingId: 1 }),
    collection("orders").createIndex({ status: 1, createdAt: -1 }),
    collection("orders").createIndex({ paymentStatus: 1 }),
    collection("orders").createIndex(
      { listingId: 1 },
      {
        unique: true,
        partialFilterExpression: { active: true },
        name: "one_active_order_per_listing",
      },
    ),

    collection("payments").createIndex({ orderId: 1, createdAt: -1 }),
    collection("payments").createIndex(
      { transactionId: 1 },
      {
        unique: true,
        partialFilterExpression: { transactionId: { $type: "string" } },
        name: "unique_transaction_id",
      },
    ),
    collection("payments").createIndex(
      { sessionId: 1 },
      {
        unique: true,
        partialFilterExpression: { sessionId: { $type: "string" } },
        name: "unique_checkout_session",
      },
    ),
    collection("payments").createIndex(
      { orderId: 1 },
      {
        unique: true,
        partialFilterExpression: { status: "paid" },
        name: "one_paid_payment_per_order",
      },
    ),
    collection("payments").createIndex({ buyerId: 1, createdAt: -1 }),
    collection("payments").createIndex({ sellerId: 1, createdAt: -1 }),
    collection("payments").createIndex({ status: 1, createdAt: -1 }),

    collection("reviews").createIndex({ orderId: 1 }, { unique: true }),
    collection("reviews").createIndex({ sellerId: 1, createdAt: -1 }),
    collection("reviews").createIndex({ reviewerId: 1, createdAt: -1 }),
    collection("reviews").createIndex({ listingId: 1, createdAt: -1 }),

    collection("notifications").createIndex({ userId: 1, createdAt: -1 }),
    collection("notifications").createIndex({ userId: 1, isRead: 1 }),

    collection("sellerApplications").createIndex({ userId: 1, createdAt: -1 }),
    collection("sellerApplications").createIndex({ status: 1, createdAt: -1 }),
    collection("sellerApplications").createIndex(
      { userId: 1 },
      {
        unique: true,
        partialFilterExpression: { status: "pending" },
        name: "one_pending_application_per_user",
      },
    ),
  ]);
}

/** Only called during an intentional application shutdown. */
export async function closeDB() {
  if (client) {
    await client.close().catch(() => {});
  }
  client = null;
  db = null;
  connecting = null;
}
