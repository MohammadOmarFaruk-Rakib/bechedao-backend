export const ROLES = ["admin", "user", "seller"];

export const SELLER_STATUSES = ["pending", "approved", "rejected"];

export const LISTING_CONDITIONS = ["new", "like-new", "used", "refurbished"];

export const LISTING_STATUSES = ["pending", "approved", "rejected", "sold", "active"];

// Legacy listings may still carry "active"; treat both as publicly visible.
export const PUBLIC_LISTING_STATUSES = ["approved", "active"];

export const ORDER_STATUSES = [
  "pending",
  "confirmed",
  "shipped",
  "delivered",
  "cancelled",
  "refunded",
];

export const PAYMENT_STATUSES = ["pending", "paid", "failed", "refunded"];

// Payment state stored on an order (separate from the payments collection).
export const ORDER_PAYMENT_STATUSES = ["unpaid", "paid", "refunded"];

export const CURRENCY = "bdt";

export const MAX_LISTING_IMAGES = 5;
export const MAX_LISTING_PRICE = 10_000_000;
export const MIN_LISTING_PRICE = 1;
