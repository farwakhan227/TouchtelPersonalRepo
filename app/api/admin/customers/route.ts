import { NextResponse } from "next/server";
import { adminCan } from "@/lib/admin/permissions";
import { getCurrentAdmin } from "@/lib/server/admin-auth";
import { adminRedirect } from "@/lib/server/admin/redirect";
import { adminRequestOriginAllowed } from "@/lib/server/admin/request-origin";
import { CustomerFormError, createStoreCustomer, searchStoreCustomers } from "@/lib/server/customers/store";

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

export async function POST(request: Request) {
  if (!adminRequestOriginAllowed(request)) return deny("Invalid request origin.", 403);
  const admin = await getCurrentAdmin();
  if (!admin) return adminRedirect("/admin/login", request);
  if (!adminCan(admin.role, "orders")) return adminRedirect("/admin/customers/new?error=forbidden", request);
  const form = await request.formData();
  const text = (key: string) => String(form.get(key) ?? "");
  try {
    const id = await createStoreCustomer({ name: text("name"), phone: text("phone"), email: text("email") });
    return adminRedirect(`/admin/customers/${id}?created=1`, request);
  } catch (error) {
    if (error instanceof CustomerFormError) return adminRedirect(`/admin/customers/new?error=${error.code}`, request);
    console.error("Customer create failed");
    return adminRedirect("/admin/customers/new?error=unavailable", request);
  }
}
