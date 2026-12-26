const STRIPE_API = "https://api.stripe.com/v1";

function secretKey() {
  const key = process.env.STRIPE_SECRET_KEY;
  if (!key) throw new Error("STRIPE_SECRET_KEY is missing");
  return key;
}

/** Minimal Stripe REST client (no SDK, no webhooks). */
function encode(params, prefix = "") {
  const search = new URLSearchParams();
  const walk = (value, key) => {
    if (value === undefined || value === null) return;
    if (Array.isArray(value)) {
      value.forEach((item, index) => walk(item, `${key}[${index}]`));
      return;
    }
    if (typeof value === "object") {
      Object.entries(value).forEach(([childKey, childValue]) =>
        walk(childValue, key ? `${key}[${childKey}]` : childKey),
      );
      return;
    }
    search.append(key, String(value));
  };
  walk(params, prefix);
  return search;
}

export async function stripeRequest(
  path,
  { method = "GET", params, idempotencyKey } = {},
) {
  const query =
    method === "GET" && params ? `?${encode(params).toString()}` : "";
  const body =
    method !== "GET" && params ? encode(params).toString() : undefined;

  const response = await fetch(`${STRIPE_API}${path}${query}`, {
    method,
    headers: {
      Authorization: `Bearer ${secretKey()}`,
      ...(body ? { "Content-Type": "application/x-www-form-urlencoded" } : {}),
      ...(idempotencyKey ? { "Idempotency-Key": idempotencyKey } : {}),
    },
    body,
    cache: "no-store",
    signal: AbortSignal.timeout(20000),
  });

  const data = await response.json().catch(() => null);

  if (!response.ok) {
    const error = new Error(
      data?.error?.message || `Stripe request failed (${response.status})`,
    );
    error.status = 502;
    error.code = "STRIPE_ERROR";
    error.stripe = data?.error || null;
    throw error;
  }

  return data;
}

export function getCheckoutSession(sessionId) {
  return stripeRequest(`/checkout/sessions/${encodeURIComponent(sessionId)}`, {
    params: { expand: ["line_items"] },
  });
}

export function createCheckoutSession(params, idempotencyKey) {
  return stripeRequest("/checkout/sessions", {
    method: "POST",
    params,
    idempotencyKey,
  });
}

export function createRefund(paymentIntentId, orderId) {
  return stripeRequest("/refunds", {
    method: "POST",
    params: {
      payment_intent: paymentIntentId,
      metadata: { orderId },
    },
    idempotencyKey: `bechedaw-refund-${orderId}`,
  });
}
