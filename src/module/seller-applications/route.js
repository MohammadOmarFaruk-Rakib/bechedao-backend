import express from "express";
import {
  applyAsSeller,
  getMyApplication,
  listApplications,
  getApplicationById,
  approveApplication,
  rejectApplication,
} from "./controller.js";
import { asyncHandler } from "../../utils/helpers.js";
import {
  requireAdmin,
  requireAuth,
  verifyJWT,
} from "../../middleware/auth.js";

const router = express.Router();

router.post("/", verifyJWT, requireAuth, asyncHandler(applyAsSeller));
router.get("/me", verifyJWT, requireAuth, asyncHandler(getMyApplication));
router.get("/", verifyJWT, requireAuth, requireAdmin, asyncHandler(listApplications));
router.get("/:id", verifyJWT, requireAuth, requireAdmin, asyncHandler(getApplicationById));
router.patch("/:id/approve", verifyJWT, requireAuth, requireAdmin, asyncHandler(approveApplication));
router.patch("/:id/reject", verifyJWT, requireAuth, requireAdmin, asyncHandler(rejectApplication));

export default router;
