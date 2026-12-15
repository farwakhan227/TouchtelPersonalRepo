import { NextResponse } from "next/server";
import { adminCan } from "@/lib/admin/permissions";
import { adminRequestOriginAllowed } from "@/lib/server/admin/request-origin";
import { getCurrentAdmin } from "@/lib/server/admin-auth";
import { OrderError } from "@/lib/server/orders/errors";

const messages: Record<string, string> = {
  "empty-cart": "Add at least one product.",
  "invalid-quantity": "Check the quantities and try again.",
  "invalid-tax": "Check the tax amount on each product.",
  "invalid-price": "Check the price on each product.",
  "invalid-payment": "Payment amounts must add up to the sale total.",
  "invalid-balance": "The previous balance payment is larger than the amount still owed.",
  "invalid-name": "Enter the customer's name, or leave it blank.",
  "invalid-email": "Enter a valid email address, or leave it blank.",
  "invalid-phone": "Enter a valid phone number, or leave it blank.",
  "invalid-discount": "Enter a fixed amount or a whole percent that leaves at least $0.01 to pay.",
  "invalid-total": "Enter a sale total of at least $0.01.",
  "invalid-customer": "Choose a saved customer, or enter a new customer name.",
  "invalid-sale-date": "Choose today or an earlier sale date.",
  "customer-not-found": "That customer could not be found. Choose the customer again.",
  "insufficient-stock": "A tracked product does not have enough stock.",
  "unavailable-product": "One of the products is no longer available.",
  "card-unconfirmed": "The card payment did not match this sale. The charge was not kept.",
  "card-unavailable": "Card payments are not available until Stripe keys are configured.",
  "card-minimum": "The card amount must be at least $0.50.",
  "card-failed": "The card payment did not succeed.",
  unavailable: "The sale could not be saved. Try again.",
};

export function saleError(error: unknown) {
  const code = error instanceof OrderError ? error.code : "unavailable";
  if (!(error instanceof OrderError)) console.error("Walk-in sale failed", error instanceof Error ? error.message : "unknown");
  const status = code === "insufficient-stock" || code === "unavailable-product" ? 409 : code === "card-unconfirmed" || code === "card-failed" ? 402 : 400;
  return NextResponse.json({ error: code, message: messages[code] ?? messages.unavailable }, { status, headers: { "Cache-Control": "no-store" } });
}

function deny(message: string, status: number) {
  return NextResponse.json({ error: message, message }, { status, headers: { "Cache-Control": "no-store" } });
}

export async function requireSaleRequest(request: Request, options?: { checkOrigin?: boolean }) {
  const admin = await getCurrentAdmin();
  if (!admin) return { admin: null, denied: deny("Sign in to the admin again.", 401) };
  if (!adminCan(admin.role, "orders")) return { admin: null, denied: deny("Order permission is required.", 403) };
  if (options?.checkOrigin !== false && !adminRequestOriginAllowed(request)) return { admin: null, denied: deny("Invalid request origin.", 403) };
  return { admin, denied: null };
}
