import { collection } from "../../config/db.js";
import { toId } from "../../utils/helpers.js";

export function applicationsCollection() {
  return collection("sellerApplications");
}

export function insertApplication(data) {
  return applicationsCollection().insertOne(data);
}

export function findApplicationById(id) {
  return applicationsCollection().findOne({ _id: toId(id) });
}

export function findLatestApplicationByUser(userId) {
  return applicationsCollection()
    .find({ userId: toId(userId) })
    .sort({ createdAt: -1 })
    .limit(1)
    .next();
}

export function findPendingApplicationByUser(userId) {
  return applicationsCollection().findOne({ userId: toId(userId), status: "pending" });
}

export function listApplicationsWithUsers({ filter, skip, limit }) {
  return applicationsCollection()
    .aggregate([
      { $match: filter },
      { $sort: { createdAt: -1 } },
      { $skip: skip },
      { $limit: limit },
      {
        $lookup: {
          from: "user",
          localField: "userId",
          foreignField: "_id",
          as: "user",
        },
      },
      { $unwind: { path: "$user", preserveNullAndEmptyArrays: true } },
      {
        $project: {
          _id: 1,
          userId: 1,
          businessName: 1,
          businessDescription: 1,
          status: 1,
          autoCreated: 1,
          reviewedBy: 1,
          reviewedAt: 1,
          rejectionReason: 1,
          createdAt: 1,
          updatedAt: 1,
          user: {
            id: "$user._id",
            name: "$user.name",
            email: "$user.email",
            image: "$user.image",
            role: "$user.role",
            sellerStatus: "$user.sellerStatus",
          },
        },
      },
    ])
    .toArray();
}

export function countApplications(filter) {
  return applicationsCollection().countDocuments(filter);
}
