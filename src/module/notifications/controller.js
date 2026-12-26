import { collection } from "../../config/db.js";
import {
  httpError,
  iso,
  paged,
  pagination,
  toId,
  validId,
} from "../../utils/helpers.js";

function serializeNotification(doc) {
  return {
    id: String(doc._id),
    type: doc.type || "general",
    title: doc.title || "",
    message: doc.message || "",
    relatedId: doc.relatedId || null,
    isRead: doc.isRead === true,
    createdAt: iso(doc.createdAt),
  };
}

export async function listNotifications(req, res) {
  const { page, limit, skip } = pagination(req.query, { defaultLimit: 10, maxLimit: 50 });
  const filter = { userId: toId(req.user.id) };
  if (req.query.unread === "true") filter.isRead = false;

  const [items, total, unreadCount] = await Promise.all([
    collection("notifications")
      .find(filter)
      .sort({ createdAt: -1, _id: -1 })
      .skip(skip)
      .limit(limit)
      .toArray(),
    collection("notifications").countDocuments(filter),
    collection("notifications").countDocuments({ userId: toId(req.user.id), isRead: false }),
  ]);

  res.json({
    ...paged(items.map(serializeNotification), total, page, limit),
    unreadCount,
  });
}

export async function markNotificationRead(req, res) {
  const { id } = req.params;
  if (!validId(id)) throw httpError(400, "Invalid notification ID");
  const updated = await collection("notifications").findOneAndUpdate(
    { _id: toId(id), userId: toId(req.user.id) },
    { $set: { isRead: true, readAt: new Date() } },
    { returnDocument: "after" },
  );
  if (!updated) throw httpError(404, "Notification not found");
  res.json({
    success: true,
    message: "Notification marked as read",
    data: serializeNotification(updated),
  });
}

export async function markAllNotificationsRead(req, res) {
  const result = await collection("notifications").updateMany(
    { userId: toId(req.user.id), isRead: false },
    { $set: { isRead: true, readAt: new Date() } },
  );
  res.json({
    success: true,
    message: "All notifications marked as read",
    data: { modifiedCount: result.modifiedCount || 0 },
  });
}

export async function deleteNotification(req, res) {
  const { id } = req.params;
  if (!validId(id)) throw httpError(400, "Invalid notification ID");
  const result = await collection("notifications").deleteOne({
    _id: toId(id),
    userId: toId(req.user.id),
  });
  if (result.deletedCount === 0) throw httpError(404, "Notification not found");
  res.json({ success: true, message: "Notification deleted" });
}
