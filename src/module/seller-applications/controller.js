import {
  applicationsCollection,
  findApplicationById,
  findLatestApplicationByUser,
  findPendingApplicationByUser,
  insertApplication,
  listApplicationsWithUsers,
  countApplications,
} from "./model.js";
import { findUserById, updateUserFields } from "../users/model.js";
import {
  cleanString,
  httpError,
  isHttpUrl,
  iso,
  paginatedResult,
  pagination,
  toId,
  validId,
} from "../../utils/helpers.js";
import { notify } from "../../utils/notifications.js";

export function serializeApplication(doc, { includeDocument = false } = {}) {
  if (!doc) return null;
  const result = {
    id: String(doc._id),
    userId: String(doc.userId),
    businessName: doc.businessName || "",
    businessDescription: doc.businessDescription || "",
    status: doc.status,
    reviewedBy: doc.reviewedBy ? String(doc.reviewedBy) : null,
    reviewedAt: iso(doc.reviewedAt),
    rejectionReason: doc.rejectionReason || "",
    autoCreated: doc.autoCreated === true,
    createdAt: iso(doc.createdAt),
    updatedAt: iso(doc.updatedAt),
  };
  if (includeDocument) result.nidOrDocument = doc.nidOrDocument || "";
  return result;
}

export async function applyAsSeller(req, res) {
  if (req.user.role === "seller" && req.user.sellerStatus === "approved") {
    throw httpError(409, "Your account is already an approved seller");
  }
  const existing = await findPendingApplicationByUser(req.user.id);
  // A pending application that already has a document cannot be re-submitted.
  // Pending applications auto-created at seller signup have no document yet and
  // may be completed through this endpoint.
  if (existing && existing.nidOrDocument) {
    throw httpError(409, "You already have a seller application awaiting review");
  }

  const body = req.body || {};
  const businessName = cleanString(body.businessName, 100);
  const businessDescription = cleanString(body.businessDescription, 1000);
  const nidOrDocument = cleanString(body.nidOrDocument, 2048);

  if (businessName.length < 2) throw httpError(400, "Business name must be at least 2 characters");
  if (businessDescription.length < 10) {
    throw httpError(400, "Business description must be at least 10 characters");
  }
  if (!isHttpUrl(nidOrDocument)) {
    throw httpError(400, "Upload a valid NID or supporting document");
  }

  const now = new Date();
  const doc = {
    userId: toId(req.user.id),
    businessName,
    businessDescription,
    nidOrDocument,
    status: "pending",
    reviewedBy: null,
    reviewedAt: null,
    rejectionReason: "",
    createdAt: now,
    updatedAt: now,
  };

  let result;
  let created = true;
  if (existing) {
    const updated = await applicationsCollection().findOneAndUpdate(
      { _id: existing._id, status: "pending" },
      {
        $set: {
          businessName,
          businessDescription,
          nidOrDocument,
          updatedAt: now,
        },
        // Completing an auto-created signup placeholder clears its marker.
        $unset: { autoCreated: "" },
      },
      { returnDocument: "after" },
    );
    if (!updated) throw httpError(409, "You already have a seller application awaiting review");
    result = { insertedId: updated._id, application: updated };
    created = false;
  } else {
    try {
      const inserted = await insertApplication(doc);
      result = { insertedId: inserted.insertedId };
    } catch (error) {
      if (error?.code === 11000) {
        throw httpError(409, "You already have a seller application awaiting review");
      }
      throw error;
    }
  }

  const profileUpdates = { businessName, businessDescription };
  // Re-applying sellers return to the pending queue.
  if (req.user.role === "seller") profileUpdates.sellerStatus = "pending";
  await updateUserFields(req.user.id, profileUpdates);

  const saved = result.application || { ...doc, _id: result.insertedId };
  res.status(created ? 201 : 200).json({
    success: true,
    message: "Seller application submitted for review",
    data: {
      ...serializeApplication(saved),
      nidOrDocument,
    },
  });
}

export async function getMyApplication(req, res) {
  const doc = await findLatestApplicationByUser(req.user.id);
  res.json({
    success: true,
    data: doc ? serializeApplication(doc, { includeDocument: true }) : null,
  });
}

export async function listApplications(req, res) {
  const { page, limit, skip } = pagination(req.query, { defaultLimit: 10, maxLimit: 50 });
  const filter = {};
  const status = cleanString(req.query.status, 20);
  if (status) {
    if (!["pending", "approved", "rejected"].includes(status)) {
      throw httpError(400, "Invalid application status filter");
    }
    filter.status = status;
  }
  const search = cleanString(req.query.search, 100);
  if (search) {
    filter.businessName = new RegExp(search.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "i");
  }

  const [items, total] = await Promise.all([
    listApplicationsWithUsers({ filter, skip, limit }),
    countApplications(filter),
  ]);

  res.json(
    paginatedResult(
      items.map((item) => ({
        ...serializeApplication(item),
        user: item.user
          ? {
              id: item.user.id ? String(item.user.id) : null,
              name: item.user.name || "",
              email: item.user.email || "",
              image: item.user.image || "",
              role: item.user.role || "user",
              sellerStatus: item.user.sellerStatus || null,
            }
          : null,
      })),
      total,
      page,
      limit,
    ),
  );
}

export async function getApplicationById(req, res) {
  const { id } = req.params;
  if (!validId(id)) throw httpError(400, "Invalid application ID");
  const doc = await findApplicationById(id);
  if (!doc) throw httpError(404, "Application not found");
  const user = await findUserById(String(doc.userId));
  res.json({
    success: true,
    data: {
      ...serializeApplication(doc, { includeDocument: true }),
      user: user
        ? {
            id: String(user._id),
            name: user.name || "",
            email: user.email || "",
            image: user.image || "",
            phone: user.phone || "",
            address: user.address || "",
            role: user.role || "user",
            sellerStatus: user.sellerStatus || null,
            createdAt: iso(user.createdAt),
          }
        : null,
    },
  });
}

function reviewError() {
  return httpError(409, "This application has already been reviewed");
}

export async function approveApplication(req, res) {
  const { id } = req.params;
  if (!validId(id)) throw httpError(400, "Invalid application ID");
  const existing = await findApplicationById(id);
  if (!existing) throw httpError(404, "Application not found");
  // Applications auto-created at seller signup have no document yet; the seller
  // must complete the form (which fills nidOrDocument) before it can be approved.
  if (existing.autoCreated === true && !existing.nidOrDocument) {
    throw httpError(
      409,
      "This seller has not submitted their shop details and verification document yet",
      "APPLICATION_INCOMPLETE",
    );
  }

  const reviewedAt = new Date();
  const result = await applicationsCollection().findOneAndUpdate(
    { _id: toId(id), status: "pending" },
    {
      $set: {
        status: "approved",
        reviewedBy: toId(req.user.id),
        reviewedAt,
        rejectionReason: "",
        updatedAt: reviewedAt,
      },
    },
    { returnDocument: "after" },
  );
  if (!result) throw reviewError();

  const user = await findUserById(String(existing.userId));
  if (user) {
    await updateUserFields(String(existing.userId), {
      role: "seller",
      sellerStatus: "approved",
      businessName: user.businessName || existing.businessName || "",
      businessDescription: user.businessDescription || existing.businessDescription || "",
    });
  }

  await notify(
    String(existing.userId),
    "seller_application_approved",
    "Seller application approved",
    "Congratulations! Your seller application was approved. You can now create listings from your seller dashboard.",
  );

  res.json({
    success: true,
    message: "Seller application approved",
    data: serializeApplication(result, { includeDocument: true }),
  });
}

export async function rejectApplication(req, res) {
  const { id } = req.params;
  if (!validId(id)) throw httpError(400, "Invalid application ID");
  const existing = await findApplicationById(id);
  if (!existing) throw httpError(404, "Application not found");

  const reason = cleanString(req.body?.reason, 500);
  if (reason.length < 3) {
    throw httpError(400, "A rejection reason of at least 3 characters is required");
  }
  const reviewedAt = new Date();
  const result = await applicationsCollection().findOneAndUpdate(
    { _id: toId(id), status: "pending" },
    {
      $set: {
        status: "rejected",
        reviewedBy: toId(req.user.id),
        reviewedAt,
        rejectionReason: reason,
        updatedAt: reviewedAt,
      },
    },
    { returnDocument: "after" },
  );
  if (!result) throw reviewError();

  // Rejection preserves the account's role; the user can apply again later.
  const user = await findUserById(String(existing.userId));
  if (user) {
    await updateUserFields(String(existing.userId), { sellerStatus: "rejected" });
  }

  await notify(
    String(existing.userId),
    "seller_application_rejected",
    "Seller application update",
    reason
      ? `Your seller application was not approved. Reason: ${reason}`
      : "Your seller application was not approved. You may apply again with updated details.",
  );

  res.json({
    success: true,
    message: "Seller application rejected",
    data: serializeApplication(result, { includeDocument: true }),
  });
}
