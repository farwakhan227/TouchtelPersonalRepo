import { NextResponse } from "next/server";
import { claimRateLimit, requestClientAddress } from "@/lib/server/admin/rate-limit";
import { ADMIN_PASSWORD_PROOF_COOKIE, adminPasswordMessage, adminPasswordProofCookieOptions, verifyForgotAdminPasswordOtp } from "@/lib/server/admin/password-otp";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  const claim = await claimRateLimit("admin-password-verify", requestClientAddress(request));
  if (!claim) return NextResponse.json({ error: "limited", message: adminPasswordMessage("limited") }, { status: 429 });

  try {
    const body = (await request.json().catch(() => null)) as { email?: unknown; code?: unknown } | null;
    const result = await verifyForgotAdminPasswordOtp(body?.email, String(body?.code ?? ""));
    if (result.status !== "verified") {
      const status = result.status === "unavailable" ? 500 : 400;
      const code = result.status === "invalid" ? "invalid-code" : result.status;
      return NextResponse.json({ error: code, message: adminPasswordMessage(code) }, { status });
    }

    const response = NextResponse.json({ ok: true });
    response.cookies.set(ADMIN_PASSWORD_PROOF_COOKIE, result.proof, adminPasswordProofCookieOptions());
    return response;
  } catch {
    console.error("Admin password reset verification failed");
    return NextResponse.json({ error: "unavailable", message: adminPasswordMessage("unavailable") }, { status: 500 });
  }
}
