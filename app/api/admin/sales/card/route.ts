import { NextResponse } from "next/server";
import { requireSaleRequest, saleError } from "@/app/api/admin/sales/guard";
import { OrderError } from "@/lib/server/orders/errors";
import { StripeConfigError, stripeConfig } from "@/lib/server/payments/config";
import { createCardPaymentIntent } from "@/lib/server/payments/stripe";
import { applyTotalOverride, assertWalkInPayments, cardPortionCents, quoteWalkInSale, readWalkInSale, walkInBinding } from "@/lib/server/orders/walk-in";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  const gate = await requireSaleRequest(request);
  if (gate.denied || !gate.admin) return gate.denied;
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return saleError(new OrderError("unavailable"));
  }
  try {
    const sale = readWalkInSale(body);
    const quote = await quoteWalkInSale(body);
    const totalCents = applyTotalOverride(
      {
        discountCents: quote.discountCents,
        voucherPercent: null,
        subtotalCents: quote.subtotalCents,
        taxCents: quote.taxCents,
        totalCents: quote.totalCents,
      },
      sale.totalOverrideCents,
    ).totalCents;
    const { cardCents } = assertWalkInPayments(sale.payments, totalCents, sale.customer.mode !== "walk-in");
    if (cardCents < 1 || cardCents !== cardPortionCents(sale.payments)) throw new OrderError("invalid-payment");
    if (!stripeConfig()) throw new OrderError("card-unavailable");
    const intent = await createCardPaymentIntent(cardCents, await walkInBinding(sale, totalCents));
    if (!intent) throw new OrderError("card-unavailable");
    return NextResponse.json({ clientSecret: intent.clientSecret }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    if (error instanceof StripeConfigError) return saleError(new OrderError("card-unavailable"));
    return saleError(error);
  }
}
