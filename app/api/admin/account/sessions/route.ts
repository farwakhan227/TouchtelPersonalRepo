import { AdminAccountError, revokeAllAdminSessions, revokeOtherAdminSessions } from "@/lib/server/admin/account";
import { ADMIN_SESSION_COOKIE, adminSessionCookieOptions, getCurrentAdmin } from "@/lib/server/admin-auth";
import { adminURL, adminRedirect } from "@/lib/server/admin/redirect";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  const admin = await getCurrentAdmin();
  if (!admin) return adminRedirect(adminURL("/admin/login", request));
  const form = await request.formData();
  const action = String(form.get("action") ?? "");
  try {
    if (action === "everywhere") {
      await revokeAllAdminSessions(admin.id);
      const response = adminRedirect(adminURL("/admin/login?notice=signed-out", request));
      response.cookies.set(ADMIN_SESSION_COOKIE, "", adminSessionCookieOptions(0));
      return response;
    }
    if (action !== "others") throw new AdminAccountError("unavailable");
    await revokeOtherAdminSessions(admin);
    return adminRedirect(adminURL("/admin/settings?saved=sessions", request));
  } catch (error) {
    const code = error instanceof AdminAccountError ? error.code : "unavailable";
    if (!(error instanceof AdminAccountError)) console.error("Admin session update failed");
    return adminRedirect(adminURL(`/admin/settings?error=${code}`, request));
  }
}
