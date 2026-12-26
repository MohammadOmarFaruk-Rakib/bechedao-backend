import express from "express";
import cors from "cors";
import { databaseMiddleware } from "./middleware/databaseMiddleware.js";
import usersRouter from "./module/users/route.js";
import sellerApplicationsRouter from "./module/seller-applications/route.js";
import categoriesRouter from "./module/categories/route.js";
import listingsRouter from "./module/listings/route.js";
import ordersRouter from "./module/orders/route.js";
import paymentsRouter from "./module/payments/route.js";
import reviewsRouter from "./module/reviews/route.js";
import wishlistRouter from "./module/wishlist/route.js";
import notificationsRouter from "./module/notifications/route.js";
import analyticsRouter from "./module/analytics/route.js";
import aiRouter from "./module/ai/route.js";
import uploadsRouter from "./module/uploads/route.js";

function allowedOrigins() {
  const configured =
    process.env.FRONTEND_URL || process.env.CLIENT_URL || "http://localhost:3000";
  return configured
    .split(",")
    .map((origin) => origin.trim().replace(/\/+$/, ""))
    .filter(Boolean);
}

const app = express();
app.set("trust proxy", 1);
app.disable("x-powered-by");

app.use(
  cors({
    origin: (origin, callback) => {
      // Requests without an Origin header (curl, server-to-server) are allowed.
      if (!origin) return callback(null, true);
      const normalized = origin.replace(/\/+$/, "");
      if (allowedOrigins().includes(normalized)) return callback(null, true);
      return callback(new Error("Not allowed by CORS"));
    },
    methods: ["GET", "POST", "PATCH", "PUT", "DELETE", "OPTIONS"],
    allowedHeaders: ["Content-Type", "Authorization"],
    maxAge: 86400,
  }),
);

app.use(express.json({ limit: "8mb" }));

app.get("/", (_req, res) => {
  res.json({
    success: true,
    name: "Bechedaw API",
    message: "Bechedaw.com marketplace API is running.",
    health: "/api/health",
  });
});

app.get("/api/health", (_req, res) => {
  res.json({
    success: true,
    status: "ok",
    service: "bechedaw-api",
    time: new Date().toISOString(),
  });
});

// Every business route below /api requires a live MongoDB connection.
app.use("/api", databaseMiddleware);

app.use("/api/users", usersRouter);
app.use("/api/seller-applications", sellerApplicationsRouter);
app.use("/api/categories", categoriesRouter);
app.use("/api/listings", listingsRouter);
app.use("/api/orders", ordersRouter);
app.use("/api/payments", paymentsRouter);
app.use("/api/reviews", reviewsRouter);
app.use("/api/wishlist", wishlistRouter);
app.use("/api/notifications", notificationsRouter);
app.use("/api/analytics", analyticsRouter);
app.use("/api/ai", aiRouter);
app.use("/api/uploads", uploadsRouter);

app.use((_req, res) => {
  res.status(404).json({ success: false, message: "API endpoint not found." });
});

// Centralised error handler. Internal details are never leaked in production.
app.use((error, _req, res, _next) => {
  if (error?.message === "Not allowed by CORS") {
    return res.status(403).json({ success: false, message: "Origin not allowed by CORS." });
  }

  if (error?.type === "entity.too.large") {
    return res.status(413).json({
      success: false,
      code: "PAYLOAD_TOO_LARGE",
      message: "Request body is too large.",
    });
  }

  if (error instanceof SyntaxError && error?.status === 400 && "body" in error) {
    return res.status(400).json({ success: false, message: "Invalid JSON body." });
  }

  const rawStatus = Number(error?.status || error?.statusCode);
  const status = Number.isInteger(rawStatus) && rawStatus >= 400 && rawStatus <= 599
    ? rawStatus
    : 500;

  if (status >= 500) {
    console.error(`[${status}]`, error?.code || error?.name || "Error", error?.message);
  }

  if (error?.retryAfter) res.setHeader("Retry-After", String(error.retryAfter));

  const payload = {
    success: false,
    message:
      status === 500 && process.env.NODE_ENV === "production"
        ? "Internal server error."
        : status === 500
          ? "Internal server error."
          : error?.message || "Request failed.",
    ...(error?.code ? { code: String(error.code) } : {}),
  };

  if (status === 500 && process.env.NODE_ENV !== "production" && error?.stack) {
    payload.stack = error.stack;
  }

  res.status(status).json(payload);
});

export default app;
