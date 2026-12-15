import { AdminAccountError, confirmAdminEmailChange } from "@/lib/server/admin/account";
import { adminURL, adminRedirect } from "@/lib/server/admin/redirect";
import { getCurrentAdmin } from "@/lib/server/admin-auth";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  const admin = await getCurrentAdmin();
  const form = await request.formData();
  const token = String(form.get("token") ?? "");
  const back = adminURL("/admin/confirm-email", request);
  if (/^[A-Za-z0-9_-]{20,200}$/.test(token)) back.searchParams.set("token", token);
  if (!admin) {
    const login = adminURL("/admin/login", request);
    login.searchParams.set("next", `${back.pathname}${back.search}`);
    return adminRedirect(login);
  }
  try {
    await confirmAdminEmailChange(admin, token);
    return adminRedirect(adminURL("/admin/settings?saved=email-confirmed", request));
  } catch (error) {
    const code = error instanceof AdminAccountError ? error.code : "unavailable";
    if (!(error instanceof AdminAccountError)) console.error("Admin email confirmation failed");
    back.searchParams.set("error", code);
    return adminRedirect(back);
  }
}
