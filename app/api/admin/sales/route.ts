import { NextResponse } from "next/server";
import { requireSaleRequest, saleError } from "@/app/api/admin/sales/guard";
import { OrderError } from "@/lib/server/orders/errors";
import { applyTotalOverride, assertWalkInPayments, createWalkInSale, quoteWalkInSale, readWalkInSale } from "@/lib/server/orders/walk-in";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  const gate = await requireSaleRequest(request);
  if (gate.denied || !gate.admin) return gate.denied;
  let body: Record<string, unknown>;
  try {
    body = (await request.json()) as Record<string, unknown>;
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
    assertWalkInPayments(sale.payments, totalCents, sale.customer.mode !== "walk-in");
    const placed = await createWalkInSale(body, gate.admin.id);
    return NextResponse.json(placed, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    return saleError(error);
  }
}
