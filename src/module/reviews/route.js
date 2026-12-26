import express from "express";
import {
  adminListReviews,
  createReview,
  deleteReview,
  myReviews,
  recentReviews,
  sellerReviews,
} from "./controller.js";
import { asyncHandler } from "../../utils/helpers.js";
import {
  requireAdmin,
  requireAuth,
  verifyJWT,
} from "../../middleware/auth.js";

const router = express.Router();

// Public
router.get("/recent", asyncHandler(recentReviews));
router.get("/seller/:sellerId", asyncHandler(sellerReviews));

// Authenticated buyer
router.post("/", verifyJWT, requireAuth, asyncHandler(createReview));
router.get("/my", verifyJWT, requireAuth, asyncHandler(myReviews));

// Admin
router.get("/", verifyJWT, requireAuth, requireAdmin, asyncHandler(adminListReviews));
router.delete("/:id", verifyJWT, requireAuth, requireAdmin, asyncHandler(deleteReview));

export default router;
