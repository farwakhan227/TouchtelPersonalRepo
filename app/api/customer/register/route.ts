import { customerErrorMessage } from "@/lib/customer/messages";
import { claimRateLimit, requestClientAddress } from "@/lib/server/admin/rate-limit";
import {
  CUSTOMER_SESSION_COOKIE,
  createCustomerSession,
  customerSessionCookieOptions,
} from "@/lib/server/customer-auth";
import { CustomerAuthError } from "@/lib/server/customers/errors";
import { registerCustomer } from "@/lib/server/customers/profile";
import { NextResponse } from "next/server";

export const dynamic = "force-dynamic";

async function readInput(request: Request) {
  const contentType = request.headers.get("content-type") ?? "";
  if (contentType.includes("application/json")) {
    const body = (await request.json()) as Record<string, unknown>;
    return body;
  }
  const form = await request.formData();
  return {
    name: form.get("name"),
    email: form.get("email"),
    phone: form.get("phone"),
    password: form.get("password"),
    confirmPassword: form.get("confirmPassword"),
    next: form.get("next"),
  };
}

export async function POST(request: Request) {
  try {
    const claim = await claimRateLimit("customer-register", requestClientAddress(request));
    if (!claim) {
      return NextResponse.json({ error: "limited", message: customerErrorMessage("limited") }, { status: 429 });
    }
    const input = await readInput(request);
    const customer = await registerCustomer({
      name: input.name,
      email: input.email,
      phone: input.phone,
      password: input.password,
      confirmPassword: input.confirmPassword,
    });
    const token = await createCustomerSession(customer.id);
    const response = NextResponse.json({ ok: true });
    response.cookies.set(CUSTOMER_SESSION_COOKIE, token, customerSessionCookieOptions());
    return response;
  } catch (error) {
    const code = error instanceof CustomerAuthError ? error.code : "unavailable";
    if (!(error instanceof CustomerAuthError)) console.error("Customer registration failed");
    const status = code === "email-taken" ? 409 : 400;
    return NextResponse.json({ error: code, message: customerErrorMessage(code) }, { status });
  }
}
