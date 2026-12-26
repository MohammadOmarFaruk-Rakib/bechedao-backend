import express from "express";
import {
  addToWishlist,
  getWishlist,
  removeFromWishlist,
} from "./controller.js";
import { asyncHandler } from "../../utils/helpers.js";
import { requireAuth, verifyJWT } from "../../middleware/auth.js";

const router = express.Router();

router.get("/", verifyJWT, requireAuth, asyncHandler(getWishlist));
router.post("/:listingId", verifyJWT, requireAuth, asyncHandler(addToWishlist));
router.delete("/:listingId", verifyJWT, requireAuth, asyncHandler(removeFromWishlist));

export default router;
