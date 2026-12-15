import { NextResponse } from "next/server";
import { claimRateLimit, releaseRateLimit, requestClientAddress } from "@/lib/server/admin/rate-limit";
import { ADMIN_PASSWORD_PROOF_COOKIE, adminPasswordMessage, adminPasswordProofCookieOptions, requestForgotAdminPasswordOtp } from "@/lib/server/admin/password-otp";

export const dynamic = "force-dynamic";

function limited() {
  return NextResponse.json({ error: "limited", message: adminPasswordMessage("limited") }, { status: 429 });
}

export async function POST(request: Request) {
  const address = requestClientAddress(request);
  const claim = await claimRateLimit("forgot-password", `admin:${address}`);
  if (!claim) return limited();

  try {
    const body = (await request.json().catch(() => null)) as { email?: unknown } | null;
    const result = await requestForgotAdminPasswordOtp(body?.email);
    if (result.status === "invalid-email") {
      return NextResponse.json({ error: "invalid-email", message: adminPasswordMessage("invalid-email") }, { status: 400 });
    }
    if (result.status === "unknown") {
      return NextResponse.json({ error: "unknown-email", message: adminPasswordMessage("unknown-email") }, { status: 404 });
    }
    if (result.status === "cooldown") {
      await releaseRateLimit(claim);
      return NextResponse.json({ error: "cooldown", message: adminPasswordMessage("cooldown") }, { status: 429 });
    }
    if (result.status === "unavailable") {
      return NextResponse.json({ error: "unavailable", message: adminPasswordMessage("unavailable") }, { status: 500 });
    }
    if (result.status === "not-configured" && !result.previewCode) {
      return NextResponse.json({ error: "not-configured", message: adminPasswordMessage("not-configured") }, { status: 503 });
    }

    const response = NextResponse.json(
      result.status === "sent"
        ? { status: "sent" }
        : { status: "not-configured", previewCode: result.previewCode, message: "Email delivery is not configured, so no email was sent. Use this local code to test." },
    );
    response.cookies.set(ADMIN_PASSWORD_PROOF_COOKIE, "", { ...adminPasswordProofCookieOptions(), maxAge: 0 });
    return response;
  } catch {
    console.error("Admin password reset code failed");
    return NextResponse.json({ error: "unavailable", message: adminPasswordMessage("unavailable") }, { status: 500 });
  }
}
