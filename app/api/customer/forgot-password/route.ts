import { NextResponse } from "next/server";
import { customerErrorMessage } from "@/lib/customer/messages";
import { claimRateLimit, releaseRateLimit, requestClientAddress } from "@/lib/server/admin/rate-limit";
import { CUSTOMER_PASSWORD_PROOF_COOKIE, passwordProofCookieOptions, requestForgotCustomerPasswordOtp } from "@/lib/server/customers/password-otp";

export const dynamic = "force-dynamic";

function limited() {
  return NextResponse.json({ error: "limited", message: customerErrorMessage("limited") }, { status: 429 });
}

export async function POST(request: Request) {
  const address = requestClientAddress(request);
  const claim = await claimRateLimit("forgot-password", `customer:${address}`);
  if (!claim) return limited();

  try {
    const body = (await request.json().catch(() => null)) as { email?: unknown } | null;
    const result = await requestForgotCustomerPasswordOtp(body?.email);
    if (result.status === "invalid-email") {
      return NextResponse.json({ error: "invalid-email", message: customerErrorMessage("invalid-email") }, { status: 400 });
    }
    if (result.status === "unknown") {
      return NextResponse.json({ error: "unknown-email", message: customerErrorMessage("unknown-email") }, { status: 404 });
    }
    if (result.status === "cooldown") {
      await releaseRateLimit(claim);
      return NextResponse.json({ error: "cooldown", message: customerErrorMessage("cooldown") }, { status: 429 });
    }
    if (result.status === "unavailable") {
      return NextResponse.json({ error: "unavailable", message: customerErrorMessage("unavailable") }, { status: 500 });
    }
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
    console.error("Customer password reset code failed");
    return NextResponse.json({ error: "unavailable", message: customerErrorMessage("unavailable") }, { status: 500 });
  }
}
