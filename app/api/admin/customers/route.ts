import { NextResponse } from "next/server";
import { adminCan } from "@/lib/admin/permissions";
import { getCurrentAdmin } from "@/lib/server/admin-auth";
import { searchStoreCustomers } from "@/lib/server/customers/store";

export const dynamic = "force-dynamic";

function deny(message: string, status: number) {
  return NextResponse.json({ error: message, message }, { status, headers: { "Cache-Control": "no-store" } });
}

export async function GET(request: Request) {
  const admin = await getCurrentAdmin();
  if (!admin) return deny("Sign in to the admin again.", 401);
  if (!adminCan(admin.role, "orders") && !adminCan(admin.role, "repairs")) return deny("Customer permission is required.", 403);
  const query = new URL(request.url).searchParams.get("q") ?? "";
  const customers = await searchStoreCustomers(query);
  return NextResponse.json({ customers }, { headers: { "Cache-Control": "no-store" } });
}
