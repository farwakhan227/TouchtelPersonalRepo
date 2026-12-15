import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { customerErrorMessage } from "@/lib/customer/messages";
import { CustomerAuthError } from "@/lib/server/customers/errors";
import { CUSTOMER_PASSWORD_PROOF_COOKIE, passwordProofCookieOptions, resetCustomerPasswordFromProof } from "@/lib/server/customers/password-otp";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  try {
    const body = (await request.json().catch(() => null)) as { password?: unknown; confirmPassword?: unknown } | null;
    const proof = (await cookies()).get(CUSTOMER_PASSWORD_PROOF_COOKIE)?.value ?? "";
    const result = await resetCustomerPasswordFromProof({
      proof,
      password: body?.password,
      confirmPassword: body?.confirmPassword,
    });
    const response = NextResponse.json({ ok: true, email: result.email });
    response.cookies.set(CUSTOMER_PASSWORD_PROOF_COOKIE, "", { ...passwordProofCookieOptions(), maxAge: 0 });
    return response;
  } catch (error) {
    const code = error instanceof CustomerAuthError ? error.code : "unavailable";
    if (!(error instanceof CustomerAuthError)) console.error("Customer password reset failed");
    const status = code === "proof-required" ? 401 : code === "unavailable" ? 500 : 400;
    return NextResponse.json({ error: code, message: customerErrorMessage(code) }, { status });
  }
}
