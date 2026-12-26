import express from "express";
import {
  adminListPayments,
  createPaymentSession,
  getPaymentById,
  myPayments,
  refundPayment,
  verifyPayment,
} from "./controller.js";
import { asyncHandler } from "../../utils/helpers.js";
import {
  requireAdmin,
  requireAuth,
  verifyJWT,
} from "../../middleware/auth.js";

const router = express.Router();

router.post("/create", verifyJWT, requireAuth, asyncHandler(createPaymentSession));
router.post("/verify", verifyJWT, requireAuth, asyncHandler(verifyPayment));

router.get("/my", verifyJWT, requireAuth, asyncHandler(myPayments));

router.get("/", verifyJWT, requireAuth, requireAdmin, asyncHandler(adminListPayments));
router.post("/refund", verifyJWT, requireAuth, requireAdmin, asyncHandler(refundPayment));

router.get("/:id", verifyJWT, requireAuth, asyncHandler(getPaymentById));

export default router;
