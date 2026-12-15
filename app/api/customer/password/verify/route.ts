import { customerErrorMessage } from "@/lib/customer/messages";
import { claimRateLimit, requestClientAddress } from "@/lib/server/admin/rate-limit";
import { getCurrentCustomer } from "@/lib/server/customer-auth";
import { CUSTOMER_PASSWORD_PROOF_COOKIE, passwordProofCookieOptions, verifyPasswordChangeOtp } from "@/lib/server/customers/password-otp";
import { NextResponse } from "next/server";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  const customer = await getCurrentCustomer();
  if (!customer) return NextResponse.json({ error: "unauthorized", message: customerErrorMessage("unavailable") }, { status: 401 });

  const claim = await claimRateLimit("customer-password-verify", `${requestClientAddress(request)}|${customer.id}`);
  if (!claim) return NextResponse.json({ error: "limited", message: customerErrorMessage("limited") }, { status: 429 });

  try {
    const body = (await request.json()) as { code?: unknown };
    const result = await verifyPasswordChangeOtp(customer.id, String(body.code ?? ""));
    if (result.status !== "verified") {
      const status = result.status === "unavailable" ? 500 : 400;
      const code = result.status === "invalid" ? "invalid-code" : result.status;
      return NextResponse.json({ error: code, message: customerErrorMessage(code) }, { status });
    }

    const response = NextResponse.json({ ok: true });
    response.cookies.set(CUSTOMER_PASSWORD_PROOF_COOKIE, result.proof, passwordProofCookieOptions());
    return response;
  } catch {
    console.error("Password code verification failed");
    return NextResponse.json({ error: "unavailable", message: customerErrorMessage("unavailable") }, { status: 500 });
  }
}
