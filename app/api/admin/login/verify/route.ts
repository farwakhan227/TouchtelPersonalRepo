import { claimRateLimit, requestClientAddress } from "@/lib/server/admin/rate-limit";
import { ADMIN_SESSION_COOKIE, adminSessionCookieOptions, createAdminSession } from "@/lib/server/admin-auth";
import { ADMIN_LOGIN_CHALLENGE_COOKIE, verifyAdminLoginCode } from "@/lib/server/admin/login-code";
import { adminRedirect } from "@/lib/server/admin/redirect";

export const dynamic = "force-dynamic";

function cookieValue(request: Request, name: string) {
  const header = request.headers.get("cookie") ?? "";
  for (const part of header.split(";")) {
    const [key, ...rest] = part.trim().split("=");
    if (key === name) return decodeURIComponent(rest.join("="));
  }
  return "";
}

export async function POST(request: Request) {
  const form = await request.formData();
  const code = String(form.get("code") ?? "");
  const token = cookieValue(request, ADMIN_LOGIN_CHALLENGE_COOKIE);
  try {
    if (!(await claimRateLimit("admin-login-code", requestClientAddress(request)))) {
      return adminRedirect("/admin/login/verify?error=limited", request);
    }
    const result = await verifyAdminLoginCode(token, code);
    if (result.status === "expired") {
      const response = adminRedirect("/admin/login?error=code-expired", request);
      response.cookies.set(ADMIN_LOGIN_CHALLENGE_COOKIE, "", { path: "/", maxAge: 0 });
      return response;
    }
    if (result.status !== "verified") return adminRedirect(`/admin/login/verify?error=${result.status}`, request);

    const session = await createAdminSession(result.adminId);
    const response = adminRedirect(result.nextPath || "/admin", request);
    response.cookies.set(ADMIN_SESSION_COOKIE, session, adminSessionCookieOptions());
    response.cookies.set(ADMIN_LOGIN_CHALLENGE_COOKIE, "", { path: "/", maxAge: 0 });
    return response;
  } catch (error) {
    console.error("Admin login code failed", error instanceof Error ? error.message : "unknown error");
    return adminRedirect("/admin/login/verify?error=unavailable", request);
  }
}
