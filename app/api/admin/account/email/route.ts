import { AdminAccountError, requestAdminEmailChange } from "@/lib/server/admin/account";
import { getCurrentAdmin } from "@/lib/server/admin-auth";
import { publicOrigin } from "@/lib/server/public-url";
import { adminURL, adminRedirect } from "@/lib/server/admin/redirect";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  const admin = await getCurrentAdmin();
  if (!admin) return adminRedirect(adminURL("/admin/login", request));
  const form = await request.formData();
  try {
    const preview = await requestAdminEmailChange(admin, String(form.get("currentPassword") ?? ""), form.get("email"), publicOrigin(request));
    const url = adminURL("/admin/settings", request);
    url.searchParams.set("saved", preview ? "email-preview" : "email");
    if (preview) url.searchParams.set("preview", preview);
    return adminRedirect(url);
  } catch (error) {
    const code = error instanceof AdminAccountError ? error.code : "unavailable";
    if (!(error instanceof AdminAccountError)) console.error("Admin email change failed");
    return adminRedirect(adminURL(`/admin/settings?error=${code}`, request));
  }
}
