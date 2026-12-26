import express from "express";
import {
  deleteNotification,
  listNotifications,
  markAllNotificationsRead,
  markNotificationRead,
} from "./controller.js";
import { asyncHandler } from "../../utils/helpers.js";
import { requireAuth, verifyJWT } from "../../middleware/auth.js";

const router = express.Router();

router.get("/", verifyJWT, requireAuth, asyncHandler(listNotifications));
router.patch("/read-all", verifyJWT, requireAuth, asyncHandler(markAllNotificationsRead));
router.patch("/:id/read", verifyJWT, requireAuth, asyncHandler(markNotificationRead));
router.delete("/:id", verifyJWT, requireAuth, asyncHandler(deleteNotification));

export default router;
