import { toStripeCents } from "@/lib/money";
import { stripeConfig } from "@/lib/server/payments/config";

type PaymentIntent = {
  id: string;
  amount: number;
  currency: string;
  status: string;
  client_secret?: string | null;
  metadata?: { checkout?: string };
};

function stripeAuth(secretKey: string) {
  return { Authorization: `Bearer ${secretKey}` };
}

async function stripeForm(path: string, secretKey: string, body?: URLSearchParams) {
  const response = await fetch(`https://api.stripe.com/v1/${path}`, {
    method: body ? "POST" : "GET",
    headers: {
      ...stripeAuth(secretKey),
      ...(body ? { "content-type": "application/x-www-form-urlencoded" } : {}),
    },
    body,
  });
  const payload = (await response.json()) as PaymentIntent & { error?: { message?: string } };
  if (!response.ok) {
    console.error("Stripe request failed");
    return null;
  }
  return payload;
}

export async function createCardPaymentIntent(amountCents: number, checkoutHash: string) {
  const stripe = stripeConfig();
  // App money is millicents (3dp); Stripe CAD expects 2-decimal cents.
  const stripeAmount = toStripeCents(amountCents);
  if (!stripe || !Number.isSafeInteger(amountCents) || stripeAmount < 1 || !/^[a-f0-9]{64}$/.test(checkoutHash)) return null;
  const intent = await stripeForm(
    "payment_intents",
    stripe.secretKey,
    new URLSearchParams({
      amount: String(stripeAmount),
      currency: "cad",
      "automatic_payment_methods[enabled]": "true",
      description: "TouchTel order",
      "metadata[checkout]": checkoutHash,
    }),
  );
  if (!intent?.id || !intent.client_secret) return null;
  return { id: intent.id, clientSecret: intent.client_secret };
}

const CARD_BRANDS = new Set(["visa", "mastercard", "amex", "discover", "diners", "jcb", "unionpay"]);

export type StripePaymentDetails = {
  id: string;
  amount: number;
  currency: string;
  status: string;
  createdAt: string | null;
  cardBrand: string | null;
  cardLast4: string | null;
};

function stripeTime(value: unknown) {
  if (typeof value !== "number" || !Number.isFinite(value) || value < 1_000_000_000) return null;
  return new Date(value * 1000).toISOString();
}

function safeCard(charge: unknown) {
  if (!charge || typeof charge !== "object") return { cardBrand: null, cardLast4: null, createdAt: null };
  const record = charge as { created?: unknown; payment_method_details?: { card?: { brand?: unknown; last4?: unknown } } | null };
  const brand = String(record.payment_method_details?.card?.brand ?? "").trim().toLowerCase();
  const last4 = String(record.payment_method_details?.card?.last4 ?? "").trim();
  return {
    cardBrand: CARD_BRANDS.has(brand) ? brand : null,
    cardLast4: /^\d{4}$/.test(last4) ? last4 : null,
    createdAt: stripeTime(record.created),
  };
}

export async function readStripePaymentDetails(paymentIntentId: string): Promise<StripePaymentDetails | null> {
  const stripe = stripeConfig();
  if (!stripe || !/^pi_[A-Za-z0-9]+$/.test(paymentIntentId)) return null;
  const query = new URLSearchParams();
  query.append("expand[]", "latest_charge");
  const intent = await stripeForm(`payment_intents/${paymentIntentId}?${query}`, stripe.secretKey);
  if (!intent?.id || intent.currency == null || intent.amount == null || !intent.status) return null;
  const charge = safeCard((intent as { latest_charge?: unknown }).latest_charge);
  return {
    id: intent.id,
    amount: intent.amount,
    currency: intent.currency,
    status: intent.status,
    createdAt: charge.createdAt ?? stripeTime((intent as { created?: unknown }).created),
    cardBrand: charge.cardBrand,
    cardLast4: charge.cardLast4,
  };
}

export async function attachOrderNumberToPayment(paymentIntentId: string, orderNumber: string) {
  const stripe = stripeConfig();
  if (!stripe || !/^pi_[A-Za-z0-9]+$/.test(paymentIntentId) || !/^TT-\d{4}-\d{6}$/.test(orderNumber)) return false;
  const updated = await stripeForm(
    `payment_intents/${paymentIntentId}`,
    stripe.secretKey,
    new URLSearchParams({ "metadata[order_number]": orderNumber }),
  );
  return Boolean(updated?.id);
}

export async function readCardPaymentIntent(paymentIntentId: string) {
  const stripe = stripeConfig();
  if (!stripe || !/^pi_[A-Za-z0-9]+$/.test(paymentIntentId)) return null;
  const intent = await stripeForm(`payment_intents/${paymentIntentId}`, stripe.secretKey);
  if (!intent?.id) return null;
  return {
    id: intent.id,
    amount: intent.amount,
    currency: intent.currency,
    status: intent.status,
    checkout: /^[a-f0-9]{64}$/.test(intent.metadata?.checkout ?? "") ? intent.metadata?.checkout ?? null : null,
  };
}

export async function refundCardPaymentIntent(paymentIntentId: string) {
  const stripe = stripeConfig();
  if (!stripe || !/^pi_[A-Za-z0-9]+$/.test(paymentIntentId)) return false;
  const refund = await stripeForm(
    "refunds",
    stripe.secretKey,
    new URLSearchParams({ payment_intent: paymentIntentId }),
  );
  return Boolean(refund);
}
