import { adminPasswordMessage, ADMIN_PASSWORD_PROOF_COOKIE, adminPasswordProofCookieOptions, requestAdminPasswordOtp } from "@/lib/server/admin/password-otp";
import { claimRateLimit, releaseRateLimit, requestClientAddress } from "@/lib/server/admin/rate-limit";
import { getCurrentAdmin } from "@/lib/server/admin-auth";
import { NextResponse } from "next/server";

export const dynamic = "force-dynamic";

function limited() {
  return NextResponse.json({ error: "limited", message: adminPasswordMessage("limited") }, { status: 429 });
}

export async function POST(request: Request) {
  const admin = await getCurrentAdmin();
  if (!admin) return NextResponse.json({ error: "unauthorized", message: adminPasswordMessage("unavailable") }, { status: 401 });

  const address = requestClientAddress(request);
  const accountClaim = await claimRateLimit("admin-password-otp", admin.id);
  if (!accountClaim) return limited();
  const networkClaim = await claimRateLimit("admin-password-otp-ip", address);
  if (!networkClaim) {
    await releaseRateLimit(accountClaim);
    return limited();
  }

  try {
    const result = await requestAdminPasswordOtp(admin.id);
    if (result.status === "cooldown") {
      await releaseRateLimit(accountClaim);
      await releaseRateLimit(networkClaim);
      return NextResponse.json({ error: "cooldown", message: adminPasswordMessage("cooldown") }, { status: 429 });
    }
    if (result.status === "unavailable") return NextResponse.json({ error: "unavailable", message: adminPasswordMessage("unavailable") }, { status: 500 });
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
    console.error("Admin password code request failed");
    return NextResponse.json({ error: "unavailable", message: adminPasswordMessage("unavailable") }, { status: 500 });
  }
}
