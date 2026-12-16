import { claimRateLimit, requestClientAddress } from "@/lib/server/admin/rate-limit";
import { ADMIN_LOGIN_CHALLENGE_COOKIE, resendAdminLoginCode } from "@/lib/server/admin/login-code";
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
  try {
    if (!(await claimRateLimit("admin-login-resend", requestClientAddress(request)))) {
      return adminRedirect("/admin/login/verify?error=limited", request);
    }
    const result = await resendAdminLoginCode(cookieValue(request, ADMIN_LOGIN_CHALLENGE_COOKIE));
    if (result.status === "expired") return adminRedirect("/admin/login?error=code-expired", request);
    if (result.status === "cooldown") return adminRedirect("/admin/login/verify?error=cooldown", request);
    if (result.status === "unavailable") return adminRedirect("/admin/login/verify?error=unavailable", request);
    return adminRedirect("/admin/login/verify?notice=resent", request);
  } catch (error) {
    console.error("Admin login code resend failed", error instanceof Error ? error.message : "unknown error");
    return adminRedirect("/admin/login/verify?error=unavailable", request);
  }
}
