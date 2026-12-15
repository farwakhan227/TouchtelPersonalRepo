import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { AdminAccountError } from "@/lib/server/admin/account";
import { ADMIN_PASSWORD_PROOF_COOKIE, adminPasswordMessage, adminPasswordProofCookieOptions, resetAdminPasswordFromProof } from "@/lib/server/admin/password-otp";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  try {
    const body = (await request.json().catch(() => null)) as { password?: unknown; confirmPassword?: unknown } | null;
    const proof = (await cookies()).get(ADMIN_PASSWORD_PROOF_COOKIE)?.value ?? "";
    const result = await resetAdminPasswordFromProof({
      proof,
      password: body?.password,
      confirmPassword: body?.confirmPassword,
    });
    const response = NextResponse.json({ ok: true, email: result.email });
    response.cookies.set(ADMIN_PASSWORD_PROOF_COOKIE, "", { ...adminPasswordProofCookieOptions(), maxAge: 0 });
    return response;
  } catch (error) {
    const code = error instanceof AdminAccountError ? error.code : "unavailable";
    if (!(error instanceof AdminAccountError)) console.error("Admin password reset failed");
    const status = code === "proof-required" ? 401 : code === "unavailable" ? 500 : 400;
    return NextResponse.json({ error: code, message: adminPasswordMessage(code) }, { status });
  }
}
