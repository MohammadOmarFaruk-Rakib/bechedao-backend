import express from "express";
import {
  adminAnalytics,
  listingsAnalytics,
  ordersAnalytics,
  revenueAnalytics,
  sellerAnalytics,
  userAnalytics,
} from "./controller.js";
import { asyncHandler } from "../../utils/helpers.js";
import {
  requireAdmin,
  requireApprovedSeller,
  requireAuth,
  verifyJWT,
} from "../../middleware/auth.js";

const router = express.Router();

router.get("/user", verifyJWT, requireAuth, asyncHandler(userAnalytics));
router.get(
  "/seller",
  verifyJWT,
  requireAuth,
  requireApprovedSeller,
  asyncHandler(sellerAnalytics),
);

router.get("/admin", verifyJWT, requireAuth, requireAdmin, asyncHandler(adminAnalytics));
router.get("/listings", verifyJWT, requireAuth, requireAdmin, asyncHandler(listingsAnalytics));
router.get("/orders", verifyJWT, requireAuth, requireAdmin, asyncHandler(ordersAnalytics));
router.get("/revenue", verifyJWT, requireAuth, requireAdmin, asyncHandler(revenueAnalytics));

export default router;
