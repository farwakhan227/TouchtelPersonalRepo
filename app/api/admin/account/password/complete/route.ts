import { cookies } from "next/headers";
import { AdminAccountError } from "@/lib/server/admin/account";
import { getCurrentAdmin } from "@/lib/server/admin-auth";
import { ADMIN_PASSWORD_PROOF_COOKIE, adminPasswordMessage, adminPasswordProofCookieOptions, changeAdminPasswordWithOtp } from "@/lib/server/admin/password-otp";
import { NextResponse } from "next/server";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  const admin = await getCurrentAdmin();
  if (!admin?.sessionId) return NextResponse.json({ error: "unauthorized", message: adminPasswordMessage("unavailable") }, { status: 401 });

  try {
    const body = (await request.json()) as { password?: unknown; confirmPassword?: unknown };
    const proof = (await cookies()).get(ADMIN_PASSWORD_PROOF_COOKIE)?.value ?? "";
    await changeAdminPasswordWithOtp({
      adminId: admin.id,
      sessionId: admin.sessionId,
      proof,
      password: body.password,
      confirmPassword: body.confirmPassword,
    });
    const response = NextResponse.json({ ok: true });
    response.cookies.set(ADMIN_PASSWORD_PROOF_COOKIE, "", { ...adminPasswordProofCookieOptions(), maxAge: 0 });
    return response;
  } catch (error) {
    const code = error instanceof AdminAccountError ? error.code : "unavailable";
    if (!(error instanceof AdminAccountError)) console.error("Admin password change failed");
    const status = code === "proof-required" ? 401 : code === "unavailable" ? 500 : 400;
    return NextResponse.json({ error: code, message: adminPasswordMessage(code) }, { status });
  }
}
