import { AdminAccountError, changeAdminPassword } from "@/lib/server/admin/account";
import { getCurrentAdmin } from "@/lib/server/admin-auth";
import { adminURL, adminRedirect } from "@/lib/server/admin/redirect";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  const admin = await getCurrentAdmin();
  if (!admin) return adminRedirect(adminURL("/admin/login", request));
  const form = await request.formData();
  try {
    await changeAdminPassword(admin, String(form.get("currentPassword") ?? ""), String(form.get("newPassword") ?? ""), String(form.get("confirmPassword") ?? ""));
    return adminRedirect(adminURL("/admin/settings?saved=password", request));
  } catch (error) {
    const code = error instanceof AdminAccountError ? error.code : "unavailable";
    if (!(error instanceof AdminAccountError)) console.error("Admin password change failed");
    return adminRedirect(adminURL(`/admin/settings?error=${code}`, request));
  }
}
