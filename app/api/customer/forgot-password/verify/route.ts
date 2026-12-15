import { NextResponse } from "next/server";
import { customerErrorMessage } from "@/lib/customer/messages";
import { claimRateLimit, requestClientAddress } from "@/lib/server/admin/rate-limit";
import { CUSTOMER_PASSWORD_PROOF_COOKIE, passwordProofCookieOptions, verifyForgotCustomerPasswordOtp } from "@/lib/server/customers/password-otp";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  const claim = await claimRateLimit("customer-password-verify", requestClientAddress(request));
  if (!claim) return NextResponse.json({ error: "limited", message: customerErrorMessage("limited") }, { status: 429 });

  try {
    const body = (await request.json().catch(() => null)) as { email?: unknown; code?: unknown } | null;
    const result = await verifyForgotCustomerPasswordOtp(body?.email, String(body?.code ?? ""));
    if (result.status !== "verified") {
      const status = result.status === "unavailable" ? 500 : 400;
      const code = result.status === "invalid" ? "invalid-code" : result.status;
      return NextResponse.json({ error: code, message: customerErrorMessage(code) }, { status });
    }

    const response = NextResponse.json({ ok: true });
    response.cookies.set(CUSTOMER_PASSWORD_PROOF_COOKIE, result.proof, passwordProofCookieOptions());
    return response;
  } catch {
    console.error("Customer password reset verification failed");
    return NextResponse.json({ error: "unavailable", message: customerErrorMessage("unavailable") }, { status: 500 });
  }
}
