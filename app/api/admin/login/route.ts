import { claimRateLimit, releaseRateLimit } from "@/lib/server/admin/rate-limit";
import { authenticateAdmin } from "@/lib/server/admin-auth";
import { adminRedirect } from "@/lib/server/admin/redirect";
import { ADMIN_LOGIN_CHALLENGE_COOKIE, adminLoginChallengeCookieOptions, startAdminLoginCode } from "@/lib/server/admin/login-code";

export const dynamic = "force-dynamic";

function redirectTo(request: Request, path: string) {
  return adminRedirect(path, request);
}

function safeAdminNext(value: string) {
  if (!value.startsWith("/admin/confirm-email?token=")) return "";
  let token = value.slice("/admin/confirm-email?token=".length);
  try {
    token = decodeURIComponent(token);
  } catch {
    return "";
  }
  if (!/^[A-Za-z0-9_-]{20,200}$/.test(token)) return "";
  return `/admin/confirm-email?token=${encodeURIComponent(token)}`;
}

export async function POST(request: Request) {
  const form = await request.formData();
  const email = String(form.get("email") ?? "");
  const password = String(form.get("password") ?? "");

  let claim: string | null = null;
  try {
    const subject = email.trim().toLowerCase() || "blank";
    claim = await claimRateLimit("login", subject);
    if (!claim) return redirectTo(request, "/admin/login?error=limited");
    const admin = await authenticateAdmin(email, password);
    if (!admin) return redirectTo(request, "/admin/login?error=invalid");
    await releaseRateLimit(claim);
    claim = null;

    // Correct password: email a code. The session is only created after the code is verified.
    const next = safeAdminNext(String(form.get("next") ?? ""));
    const started = await startAdminLoginCode(admin, next);
    if (started.status !== "sent") return redirectTo(request, "/admin/login?error=code-unavailable");
    const response = redirectTo(request, "/admin/login/verify");
    response.cookies.set(ADMIN_LOGIN_CHALLENGE_COOKIE, started.token, adminLoginChallengeCookieOptions());
    return response;
  } catch (error) {
    if (claim) await releaseRateLimit(claim).catch(() => undefined);
    console.error("Admin login failed", error instanceof Error ? error.message : "unknown error");
    return redirectTo(request, "/admin/login?error=unavailable");
  }
}
