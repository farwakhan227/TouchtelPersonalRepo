import { cookies } from "next/headers";
import { customerErrorMessage } from "@/lib/customer/messages";
import { getCurrentCustomer } from "@/lib/server/customer-auth";
import { CustomerAuthError } from "@/lib/server/customers/errors";
import { CUSTOMER_PASSWORD_PROOF_COOKIE, changeCustomerPassword, passwordProofCookieOptions } from "@/lib/server/customers/password-otp";
import { NextResponse } from "next/server";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  const customer = await getCurrentCustomer();
  if (!customer) return NextResponse.json({ error: "unauthorized", message: customerErrorMessage("unavailable") }, { status: 401 });

  try {
    const body = (await request.json()) as { password?: unknown; confirmPassword?: unknown };
    const proof = (await cookies()).get(CUSTOMER_PASSWORD_PROOF_COOKIE)?.value ?? "";
    await changeCustomerPassword({
      customerId: customer.id,
      proof,
      password: body.password,
      confirmPassword: body.confirmPassword,
    });
    const response = NextResponse.json({ ok: true });
    response.cookies.set(CUSTOMER_PASSWORD_PROOF_COOKIE, "", { ...passwordProofCookieOptions(), maxAge: 0 });
    return response;
  } catch (error) {
    const code = error instanceof CustomerAuthError ? error.code : "unavailable";
    if (!(error instanceof CustomerAuthError)) console.error("Customer password change failed");
    const status = code === "proof-required" ? 401 : code === "unavailable" ? 500 : 400;
    return NextResponse.json({ error: code, message: customerErrorMessage(code) }, { status });
  }
}
