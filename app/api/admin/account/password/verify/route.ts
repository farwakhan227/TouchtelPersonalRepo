import { adminPasswordMessage, ADMIN_PASSWORD_PROOF_COOKIE, adminPasswordProofCookieOptions, verifyAdminPasswordOtp } from "@/lib/server/admin/password-otp";
import { claimRateLimit, requestClientAddress } from "@/lib/server/admin/rate-limit";
import { getCurrentAdmin } from "@/lib/server/admin-auth";
import { NextResponse } from "next/server";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  const admin = await getCurrentAdmin();
  if (!admin) return NextResponse.json({ error: "unauthorized", message: adminPasswordMessage("unavailable") }, { status: 401 });

  const claim = await claimRateLimit("admin-password-verify", `${requestClientAddress(request)}|${admin.id}`);
  if (!claim) return NextResponse.json({ error: "limited", message: adminPasswordMessage("limited") }, { status: 429 });

  try {
    const body = (await request.json()) as { code?: unknown };
    const result = await verifyAdminPasswordOtp(admin.id, String(body.code ?? ""));
    if (result.status !== "verified") {
      const status = result.status === "unavailable" ? 500 : 400;
      const code = result.status === "invalid" ? "invalid-code" : result.status;
      return NextResponse.json({ error: code, message: adminPasswordMessage(code) }, { status });
    }

    const response = NextResponse.json({ ok: true });
    response.cookies.set(ADMIN_PASSWORD_PROOF_COOKIE, result.proof, adminPasswordProofCookieOptions());
    return response;
  } catch {
    console.error("Admin password code verification failed");
    return NextResponse.json({ error: "unavailable", message: adminPasswordMessage("unavailable") }, { status: 500 });
  }
}
