import { customerErrorMessage } from "@/lib/customer/messages";
import { claimRateLimit, releaseRateLimit, requestClientAddress } from "@/lib/server/admin/rate-limit";
import { getCurrentCustomer } from "@/lib/server/customer-auth";
import { CUSTOMER_PASSWORD_PROOF_COOKIE, passwordProofCookieOptions, requestPasswordChangeOtp } from "@/lib/server/customers/password-otp";
import { NextResponse } from "next/server";

export const dynamic = "force-dynamic";

function limited() {
  return NextResponse.json({ error: "limited", message: customerErrorMessage("limited") }, { status: 429 });
}

export async function POST(request: Request) {
  const customer = await getCurrentCustomer();
  if (!customer) return NextResponse.json({ error: "unauthorized", message: customerErrorMessage("unavailable") }, { status: 401 });

  const address = requestClientAddress(request);
  const accountClaim = await claimRateLimit("customer-password-otp", customer.id);
  if (!accountClaim) return limited();
  const networkClaim = await claimRateLimit("customer-password-otp-ip", address);
  if (!networkClaim) {
    await releaseRateLimit(accountClaim);
    return limited();
  }

  try {
    const result = await requestPasswordChangeOtp(customer.id);
    if (result.status === "cooldown") {
      await releaseRateLimit(accountClaim);
      await releaseRateLimit(networkClaim);
      return NextResponse.json({ error: "cooldown", message: customerErrorMessage("cooldown") }, { status: 429 });
    }
    if (result.status === "unavailable") return NextResponse.json({ error: "unavailable", message: customerErrorMessage("unavailable") }, { status: 500 });
    if (result.status === "not-configured" && !result.previewCode) {
      return NextResponse.json({ error: "not-configured", message: customerErrorMessage("not-configured") }, { status: 503 });
    }

    const response = NextResponse.json(
      result.status === "sent"
        ? { status: "sent" }
        : { status: "not-configured", previewCode: result.previewCode, message: "Email delivery is not configured, so no email was sent. Use this local code to test." },
    );
    response.cookies.set(CUSTOMER_PASSWORD_PROOF_COOKIE, "", { ...passwordProofCookieOptions(), maxAge: 0 });
    return response;
  } catch {
    console.error("Password code request failed");
    return NextResponse.json({ error: "unavailable", message: customerErrorMessage("unavailable") }, { status: 500 });
  }
}
