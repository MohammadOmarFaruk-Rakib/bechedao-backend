import express from "express";
import {
  getMe,
  getUserById,
  updateProfile,
  listUsers,
  banUser,
  unbanUser,
  promoteUser,
} from "./controller.js";
import { asyncHandler } from "../../utils/helpers.js";
import {
  optionalAuth,
  requireAdmin,
  requireAuth,
  verifyJWT,
} from "../../middleware/auth.js";

const router = express.Router();

router.get("/me", verifyJWT, requireAuth, asyncHandler(getMe));
router.patch("/profile", verifyJWT, requireAuth, asyncHandler(updateProfile));
router.get("/", verifyJWT, requireAuth, requireAdmin, asyncHandler(listUsers));
router.get("/:id", optionalAuth, asyncHandler(getUserById));
router.patch("/:id/ban", verifyJWT, requireAuth, requireAdmin, asyncHandler(banUser));
router.patch("/:id/unban", verifyJWT, requireAuth, requireAdmin, asyncHandler(unbanUser));
router.patch("/:id/promote", verifyJWT, requireAuth, requireAdmin, asyncHandler(promoteUser));

export default router;
