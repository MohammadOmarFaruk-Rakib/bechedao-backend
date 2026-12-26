import { collection } from "../config/db.js";
import { toId, validId } from "./helpers.js";

/**
 * Creates an in-app notification. Notification failures must never break the
 * main business operation, so errors are logged and swallowed.
 */
export async function notify(
  userId,
  type,
  title,
  message,
  relatedId = null,
) {
  try {
    if (!validId(String(userId))) return;
    await collection("notifications").insertOne({
      userId: toId(String(userId)),
      type,
      title,
      message,
      relatedId: relatedId ? String(relatedId) : null,
      isRead: false,
      createdAt: new Date(),
    });
  } catch (error) {
    console.error("Notification failed:", error.message);
  }
}
