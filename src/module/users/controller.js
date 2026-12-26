import { collection } from "../../config/db.js";
import {
  findUserById,
  listUsersFromDB,
  countUsersInDB,
  updateUserFields,
  getSellerRatingFromDB,
  countListingsBySellerFromDB,
} from "./model.js";
import { publicUser } from "../../middleware/auth.js";
import {
  cleanString,
  escapeRegex,
  httpError,
  isHttpUrl,
  pagination,
  paginatedResult,
  toId,
  validId,
  iso,
} from "../../utils/helpers.js";
import { notify } from "../../utils/notifications.js";
import { PUBLIC_LISTING_STATUSES } from "../../config/constants.js";

export async function getMe(req, res) {
  res.json({ success: true, data: req.user });
}

export async function getUserById(req, res) {
  const { id } = req.params;
  if (!validId(id)) throw httpError(400, "Invalid user ID");
  const doc = await findUserById(id);
  if (!doc) throw httpError(404, "User not found");

  // Admins get the full account record; everyone else gets a safe public subset.
  if (req.user?.role === "admin") {
    return res.json({ success: true, data: { ...publicUser(doc), emailVerified: doc.emailVerified === true } });
  }

  const rating = await getSellerRatingFromDB(id);
  const listingsCount = await countListingsBySellerFromDB(id, PUBLIC_LISTING_STATUSES);
  res.json({
    success: true,
    data: {
      id: String(doc._id),
      name: doc.name || "",
      image: doc.image || "",
      role: doc.role || "user",
      sellerStatus: doc.sellerStatus || null,
      businessName: doc.businessName || "",
      businessDescription: doc.businessDescription || "",
      createdAt: iso(doc.createdAt),
      rating: {
        average: rating?.average ? Math.round(rating.average * 10) / 10 : 0,
        count: rating?.count || 0,
      },
      listingsCount,
    },
  });
}

function validateProfileUpdates(body) {
  const updates = {};
  if (body.name !== undefined) {
    const name = cleanString(body.name, 80);
    if (name.length < 2) throw httpError(400, "Name must be at least 2 characters");
    updates.name = name;
  }
  if (body.image !== undefined) {
    const image = cleanString(body.image, 2048);
    if (image && !isHttpUrl(image)) throw httpError(400, "Profile image must be a valid URL");
    updates.image = image;
  }
  if (body.phone !== undefined) {
    const phone = cleanString(body.phone, 30);
    if (phone && !/^[0-9+\-\s()]{6,30}$/.test(phone)) {
      throw httpError(400, "Enter a valid phone number");
    }
    updates.phone = phone;
  }
  if (body.address !== undefined) {
    updates.address = cleanString(body.address, 200);
  }
  if (body.businessName !== undefined) {
    updates.businessName = cleanString(body.businessName, 100);
  }
  if (body.businessDescription !== undefined) {
    const description = cleanString(body.businessDescription, 1000);
    if (description.length > 1000) throw httpError(400, "Business description is too long");
    updates.businessDescription = description;
  }
  return updates;
}

export async function updateProfile(req, res) {
  if (!req.body || typeof req.body !== "object" || Array.isArray(req.body)) {
    throw httpError(400, "Profile data is required");
  }
  const updates = validateProfileUpdates(req.body);
  if (Object.keys(updates).length === 0) {
    throw httpError(400, "At least one profile field is required");
  }
  const updated = await updateUserFields(req.user.id, updates);
  res.json({ success: true, message: "Profile updated", data: publicUser(updated) });
}

export async function listUsers(req, res) {
  const { page, limit, skip } = pagination(req.query, { defaultLimit: 10, maxLimit: 50 });
  const filter = {};

  const role = cleanString(req.query.role, 20);
  if (role) {
    if (!["admin", "user", "seller"].includes(role)) throw httpError(400, "Invalid role filter");
    filter.role = role;
  }

  const sellerStatus = cleanString(req.query.sellerStatus, 20);
  if (sellerStatus) {
    if (!["pending", "approved", "rejected"].includes(sellerStatus)) {
      throw httpError(400, "Invalid seller status filter");
    }
    filter.sellerStatus = sellerStatus;
  }

  const search = cleanString(req.query.search, 100);
  if (search) {
    const regex = new RegExp(escapeRegex(search), "i");
    filter.$or = [{ name: regex }, { email: regex }, { businessName: regex }];
  }

  const [users, total] = await Promise.all([
    listUsersFromDB({ filter, skip, limit }),
    countUsersInDB(filter),
  ]);

  res.json(paginatedResult(users.map(publicUser), total, page, limit));
}

async function setBanState(req, res, banned) {
  const { id } = req.params;
  if (!validId(id)) throw httpError(400, "Invalid user ID");
  const target = await findUserById(id);
  if (!target) throw httpError(404, "User not found");
  if (target.role === "admin") throw httpError(400, "Admin accounts cannot be banned");
  if (String(target._id) === req.user.id) throw httpError(400, "You cannot change your own status");

  const updated = await updateUserFields(id, { isBanned: banned });
  await notify(
    id,
    banned ? "account_banned" : "account_unbanned",
    banned ? "Account suspended" : "Account reinstated",
    banned
      ? "Your Bechedaw account has been suspended by an administrator."
      : "Your Bechedaw account has been reinstated. Welcome back!",
  );
  res.json({
    success: true,
    message: banned ? "User banned" : "User unbanned",
    data: publicUser(updated),
  });
}

export async function banUser(req, res) {
  return setBanState(req, res, true);
}

export async function unbanUser(req, res) {
  return setBanState(req, res, false);
}

export async function promoteUser(req, res) {
  const { id } = req.params;
  if (!validId(id)) throw httpError(400, "Invalid user ID");
  const target = await findUserById(id);
  if (!target) throw httpError(404, "User not found");
  if (target.role === "seller") throw httpError(409, "This account is already a seller");
  if (target.role === "admin") throw httpError(400, "Admin accounts cannot be changed here");

  const updated = await updateUserFields(id, {
    role: "seller",
    sellerStatus: "approved",
  });
  await collection("sellerApplications").updateMany(
    { userId: toId(id), status: "pending" },
    {
      $set: {
        status: "approved",
        reviewedBy: toId(req.user.id),
        reviewedAt: new Date(),
        updatedAt: new Date(),
      },
    },
  );
  await notify(
    id,
    "seller_approved",
    "You are now a verified seller",
    "An administrator promoted your account to seller. You can start creating listings now.",
  );
  res.json({ success: true, message: "User promoted to seller", data: publicUser(updated) });
}
