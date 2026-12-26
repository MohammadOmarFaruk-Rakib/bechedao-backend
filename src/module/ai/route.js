import express from "express";
import { aiChat, aiHealth } from "./controller.js";
import { asyncHandler } from "../../utils/helpers.js";
import { optionalAuth } from "../../middleware/auth.js";

const router = express.Router();

router.get("/health", asyncHandler(aiHealth));
router.post("/chat", optionalAuth, asyncHandler(aiChat));

export default router;
