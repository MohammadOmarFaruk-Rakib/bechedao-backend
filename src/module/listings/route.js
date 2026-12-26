import express from "express";
import {
  approveListing,
  createListing,
  deleteListing,
  featureListing,
  featuredListings,
  getListingById,
  listListings,
  manageListings,
  myListings,
  pendingListings,
  rejectListing,
  updateListing,
} from "./controller.js";
import { asyncHandler } from "../../utils/helpers.js";
import {
  optionalAuth,
  requireAdmin,
  requireApprovedSeller,
  requireAuth,
  verifyJWT,
} from "../../middleware/auth.js";

const router = express.Router();

// Public routes
router.get("/", asyncHandler(listListings));
router.get("/featured", asyncHandler(featuredListings));

// Seller routes (approved sellers only)
router.get("/my", verifyJWT, requireAuth, requireApprovedSeller, asyncHandler(myListings));
router.post("/", verifyJWT, requireAuth, requireApprovedSeller, asyncHandler(createListing));

// Admin routes
router.get("/manage", verifyJWT, requireAuth, requireAdmin, asyncHandler(manageListings));
router.get("/pending", verifyJWT, requireAuth, requireAdmin, asyncHandler(pendingListings));
router.patch("/:id/approve", verifyJWT, requireAuth, requireAdmin, asyncHandler(approveListing));
router.patch("/:id/reject", verifyJWT, requireAuth, requireAdmin, asyncHandler(rejectListing));
router.patch("/:id/feature", verifyJWT, requireAuth, requireAdmin, asyncHandler(featureListing));

// Owner / admin routes
router.patch("/:id", verifyJWT, requireAuth, asyncHandler(updateListing));
router.delete("/:id", verifyJWT, requireAuth, asyncHandler(deleteListing));

// Public (with optional auth for owner/admin previews)
router.get("/:id", optionalAuth, asyncHandler(getListingById));

export default router;
