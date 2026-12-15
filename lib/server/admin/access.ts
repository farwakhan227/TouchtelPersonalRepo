import { adminCan, type AdminCapability } from "@/lib/admin/permissions";
import { adminRedirect, redirectToPublicPage } from "@/lib/server/admin/redirect";
import { getCurrentAdmin, type AdminSessionUser } from "@/lib/server/admin-auth";

export async function requireAdminCapability(capability: AdminCapability): Promise<AdminSessionUser> {
  const admin = await getCurrentAdmin();
  if (!admin) redirectToPublicPage("/admin/login");
  if (!adminCan(admin.role, capability)) redirectToPublicPage("/admin?error=forbidden");
  return admin;
}

export async function requireApiCapability(request: Request, capability: AdminCapability) {
  const admin = await getCurrentAdmin();
  if (!admin) {
    return { admin: null, denied: adminRedirect("/admin/login", request) };
  }
  if (!adminCan(admin.role, capability)) {
    return { admin: null, denied: adminRedirect("/admin?error=forbidden", request) };
  }
  return { admin, denied: null };
}
