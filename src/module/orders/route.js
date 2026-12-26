import express from "express";
import {
  adminListOrders,
  cancelOrder,
  confirmOrder,
  createOrder,
  deliverOrder,
  downloadReceipt,
  getOrderById,
  myPurchases,
  mySales,
  shipOrder,
} from "./controller.js";
import { asyncHandler } from "../../utils/helpers.js";
import {
  requireAdmin,
  requireAuth,
  requireRole,
  verifyJWT,
} from "../../middleware/auth.js";

const router = express.Router();

router.post("/", verifyJWT, requireAuth, asyncHandler(createOrder));

// Buyer
router.get("/my", verifyJWT, requireAuth, asyncHandler(myPurchases));
router.get("/purchases", verifyJWT, requireAuth, asyncHandler(myPurchases));

// Seller
router.get("/sales", verifyJWT, requireAuth, requireRole("seller"), asyncHandler(mySales));

// Admin
router.get("/", verifyJWT, requireAuth, requireAdmin, asyncHandler(adminListOrders));

// Shared participant / admin
router.get("/:id/receipt", verifyJWT, requireAuth, asyncHandler(downloadReceipt));
router.patch("/:id/confirm", verifyJWT, requireAuth, requireRole("seller"), asyncHandler(confirmOrder));
router.patch("/:id/ship", verifyJWT, requireAuth, requireRole("seller"), asyncHandler(shipOrder));
router.patch("/:id/deliver", verifyJWT, requireAuth, asyncHandler(deliverOrder));
router.patch("/:id/cancel", verifyJWT, requireAuth, asyncHandler(cancelOrder));
router.get("/:id", verifyJWT, requireAuth, asyncHandler(getOrderById));

export default router;
