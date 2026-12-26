import express from "express";
import {
  listCategories,
  getCategoryById,
  createCategory,
  updateCategory,
  deleteCategory,
} from "./controller.js";
import { asyncHandler } from "../../utils/helpers.js";
import {
  optionalAuth,
  requireAdmin,
  requireAuth,
  verifyJWT,
} from "../../middleware/auth.js";

const router = express.Router();

router.get("/", optionalAuth, asyncHandler(listCategories));
router.get("/:id", optionalAuth, asyncHandler(getCategoryById));
router.post("/", verifyJWT, requireAuth, requireAdmin, asyncHandler(createCategory));
router.patch("/:id", verifyJWT, requireAuth, requireAdmin, asyncHandler(updateCategory));
router.delete("/:id", verifyJWT, requireAuth, requireAdmin, asyncHandler(deleteCategory));

export default router;
