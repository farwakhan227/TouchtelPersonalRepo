import { NextResponse } from "next/server";
import { requireSaleRequest, saleError } from "@/app/api/admin/sales/guard";
import { searchWalkInProducts } from "@/lib/server/orders/walk-in";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const gate = await requireSaleRequest(request, { checkOrigin: false });
  if (gate.denied || !gate.admin) return gate.denied;
  const query = new URL(request.url).searchParams.get("q") ?? "";
  try {
    return NextResponse.json({ products: await searchWalkInProducts(query) }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    return saleError(error);
  }
}
