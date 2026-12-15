import { getCurrentCustomer } from "@/lib/server/customer-auth";
import { CustomerAuthError } from "@/lib/server/customers/errors";
import { updateCustomerProfile } from "@/lib/server/customers/profile";
import { publicURL } from "@/lib/server/public-url";
import { NextResponse } from "next/server";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  const customer = await getCurrentCustomer();
  if (!customer) return NextResponse.redirect(publicURL("/login", request), 303);
  const form = await request.formData();
  try {
    await updateCustomerProfile(customer.id, {
      name: form.get("name"),
      phone: form.get("phone"),
      addressLine1: form.get("addressLine1"),
      addressLine2: form.get("addressLine2"),
      city: form.get("city"),
      region: form.get("region"),
      postalCode: form.get("postalCode"),
      country: form.get("country"),
    });
    return NextResponse.redirect(publicURL("/account?saved=1", request), 303);
  } catch (error) {
    const code = error instanceof CustomerAuthError ? error.code : "unavailable";
    if (!(error instanceof CustomerAuthError)) console.error("Customer profile update failed");
    return NextResponse.redirect(publicURL(`/account?error=${encodeURIComponent(code)}`, request), 303);
  }
}
