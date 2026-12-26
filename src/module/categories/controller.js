import {
  findCategoryById,
  findCategoryByName,
  insertCategory,
  listCategoriesFromDB,
  updateCategoryById,
  deleteCategoryById,
  countListingsInCategory,
} from "./model.js";
import {
  cleanString,
  httpError,
  isHttpUrl,
  iso,
  validId,
} from "../../utils/helpers.js";

export function serializeCategory(doc) {
  if (!doc) return null;
  return {
    id: String(doc._id),
    name: doc.name || "",
    description: doc.description || "",
    image: doc.image || "",
    isActive: doc.isActive !== false,
    listingCount: doc.listingCount || 0,
    createdAt: iso(doc.createdAt),
    updatedAt: iso(doc.updatedAt),
  };
}

export async function listCategories(req, res) {
  const includeInactive =
    req.query.all === "true" && req.user?.role === "admin";
  const categories = await listCategoriesFromDB(includeInactive);
  res.json({ success: true, data: categories.map(serializeCategory) });
}

export async function getCategoryById(req, res) {
  const { id } = req.params;
  if (!validId(id)) throw httpError(400, "Invalid category ID");
  const category = await findCategoryById(id);
  if (!category) throw httpError(404, "Category not found");
  if (category.isActive === false && req.user?.role !== "admin") {
    throw httpError(404, "Category not found");
  }
  const listingCount = await countListingsInCategory(id);
  res.json({
    success: true,
    data: serializeCategory({ ...category, listingCount }),
  });
}

function validateCategoryFields(body, { partial = false } = {}) {
  const fields = {};

  if (!partial || body.name !== undefined) {
    const name = cleanString(body.name, 60);
    if (name.length < 2) throw httpError(400, "Category name must be at least 2 characters");
    fields.name = name;
  }

  if (!partial || body.description !== undefined) {
    fields.description = cleanString(body.description, 500);
  }

  if (!partial || body.image !== undefined) {
    const image = cleanString(body.image, 2048);
    if (image && !isHttpUrl(image)) throw httpError(400, "Category image must be a valid URL");
    fields.image = image;
  }

  if (body.isActive !== undefined || !partial) {
    fields.isActive = body.isActive === undefined ? true : body.isActive === true;
  }

  return fields;
}

export async function createCategory(req, res) {
  const fields = validateCategoryFields(req.body || {});
  const duplicate = await findCategoryByName(fields.name);
  if (duplicate) throw httpError(409, "A category with this name already exists");

  const now = new Date();
  const doc = { ...fields, createdAt: now, updatedAt: now };
  const result = await insertCategory(doc);
  res.status(201).json({
    success: true,
    message: "Category created",
    data: serializeCategory({ ...doc, _id: result.insertedId }),
  });
}

export async function updateCategory(req, res) {
  const { id } = req.params;
  if (!validId(id)) throw httpError(400, "Invalid category ID");
  const existing = await findCategoryById(id);
  if (!existing) throw httpError(404, "Category not found");

  const body = req.body || {};
  const fields = validateCategoryFields(body, { partial: true });
  if (Object.keys(fields).length === 0) {
    throw httpError(400, "At least one field is required to update");
  }

  if (fields.name) {
    const duplicate = await findCategoryByName(fields.name);
    if (duplicate && String(duplicate._id) !== id) {
      throw httpError(409, "A category with this name already exists");
    }
  }

  let updated;
  try {
    updated = await updateCategoryById(id, fields);
  } catch (error) {
    if (error?.code === 11000) throw httpError(409, "A category with this name already exists");
    throw error;
  }

  res.json({
    success: true,
    message: "Category updated",
    data: serializeCategory(updated),
  });
}

export async function deleteCategory(req, res) {
  const { id } = req.params;
  if (!validId(id)) throw httpError(400, "Invalid category ID");
  const existing = await findCategoryById(id);
  if (!existing) throw httpError(404, "Category not found");

  const listingCount = await countListingsInCategory(id);
  if (listingCount > 0) {
    throw httpError(
      409,
      "This category has listings attached and cannot be deleted. Deactivate it instead.",
    );
  }

  await deleteCategoryById(id);
  res.json({ success: true, message: "Category deleted" });
}
