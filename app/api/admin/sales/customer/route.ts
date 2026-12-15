import { NextResponse } from "next/server";
import { adminCan } from "@/lib/admin/permissions";
import { getCurrentAdmin } from "@/lib/server/admin-auth";
import { listOpenStoreSales } from "@/lib/server/customers/store";

export const dynamic = "force-dynamic";

function deny(message: string, status: number) {
  return NextResponse.json({ error: message, message }, { status, headers: { "Cache-Control": "no-store" } });
}

export async function GET(request: Request) {
  const admin = await getCurrentAdmin();
  if (!admin) return deny("Sign in to the admin again.", 401);
  if (!adminCan(admin.role, "orders")) return deny("Order permission is required.", 403);
  const id = new URL(request.url).searchParams.get("id") ?? "";
  const sales = await listOpenStoreSales(id);
  const pendingCents = sales.reduce((sum, sale) => sum + sale.remainingCents, 0);
  return NextResponse.json({ pendingCents, sales }, { headers: { "Cache-Control": "no-store" } });
}
