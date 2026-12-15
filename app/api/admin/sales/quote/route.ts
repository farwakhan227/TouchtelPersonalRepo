import { NextResponse } from "next/server";
import { requireSaleRequest, saleError } from "@/app/api/admin/sales/guard";
import { quoteWalkInSale } from "@/lib/server/orders/walk-in";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  const gate = await requireSaleRequest(request);
  if (gate.denied || !gate.admin) return gate.denied;
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return saleError(new Error("unavailable"));
  }
  try {
    return NextResponse.json(await quoteWalkInSale(body), { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    return saleError(error);
  }
}
