import { AdminAccountError, updateAdminName } from "@/lib/server/admin/account";
import { getCurrentAdmin } from "@/lib/server/admin-auth";
import { adminURL, adminRedirect } from "@/lib/server/admin/redirect";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  const admin = await getCurrentAdmin();
  if (!admin) return adminRedirect(adminURL("/admin/login", request));
  const form = await request.formData();
  try {
    await updateAdminName(admin, form.get("name"));
    return adminRedirect(adminURL("/admin/settings?saved=name", request));
  } catch (error) {
    const code = error instanceof AdminAccountError ? error.code : "unavailable";
    if (!(error instanceof AdminAccountError)) console.error("Admin name update failed");
    return adminRedirect(adminURL(`/admin/settings?error=${code}`, request));
  }
}
