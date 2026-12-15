import { AdminAccountError, resetAdminPassword } from "@/lib/server/admin/account";
import { adminURL, adminRedirect } from "@/lib/server/admin/redirect";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  const form = await request.formData();
  const token = String(form.get("token") ?? "");
  try {
    await resetAdminPassword(token, String(form.get("newPassword") ?? ""), String(form.get("confirmPassword") ?? ""));
    return adminRedirect(adminURL("/admin/login?notice=reset", request));
  } catch (error) {
    const code = error instanceof AdminAccountError ? error.code : "unavailable";
    if (!(error instanceof AdminAccountError)) console.error("Admin password reset failed");
    const url = adminURL("/admin/reset-password", request);
    if (/^[A-Za-z0-9_-]{20,200}$/.test(token)) url.searchParams.set("token", token);
    url.searchParams.set("error", code);
    return adminRedirect(url);
  }
}
