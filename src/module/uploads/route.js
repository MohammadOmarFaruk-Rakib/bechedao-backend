import express from "express";
import { uploadDocument, uploadImage } from "./controller.js";
import { asyncHandler } from "../../utils/helpers.js";
import { requireAuth, verifyJWT } from "../../middleware/auth.js";

const router = express.Router();

router.post("/image", asyncHandler(uploadImage));
router.post("/document", verifyJWT, requireAuth, asyncHandler(uploadDocument));

export default router;
