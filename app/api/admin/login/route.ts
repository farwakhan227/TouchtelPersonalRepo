import { claimRateLimit, releaseRateLimit } from "@/lib/server/admin/rate-limit";
import {
  ADMIN_SESSION_COOKIE,
  adminSessionCookieOptions,
  authenticateAdmin,
  createAdminSession,
} from "@/lib/server/admin-auth";
import { adminRedirect } from "@/lib/server/admin/redirect";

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

    const token = await createAdminSession(admin.id);
    const next = safeAdminNext(String(form.get("next") ?? ""));
    const response = redirectTo(request, next || "/admin");
    response.cookies.set(ADMIN_SESSION_COOKIE, token, adminSessionCookieOptions());
    return response;
  } catch (error) {
    if (claim) await releaseRateLimit(claim).catch(() => undefined);
    console.error("Admin login failed", error instanceof Error ? error.message : "unknown error");
    return redirectTo(request, "/admin/login?error=unavailable");
  }
}
