import { adminCan, type AdminCapability } from "@/lib/admin/permissions";
import { getCurrentAdmin } from "@/lib/server/admin-auth";
import { adminRedirect, adminURL } from "@/lib/server/admin/redirect";
import { CatalogError } from "@/lib/server/catalog/errors";

function catalogRedirect(path: string, request: Request, params: Record<string, string>) {
  const url = adminURL(path, request);
  for (const [key, value] of Object.entries(params)) url.searchParams.set(key, value);
  return adminRedirect(url, request);
}

export type CatalogPostResult = string | { redirectTo: string; params: Record<string, string> };

export async function catalogPost(
  request: Request,
  capability: AdminCapability,
  run: (adminId: string, formData: FormData) => Promise<CatalogPostResult>,
) {
  try {
    const admin = await getCurrentAdmin();
    if (!admin) return catalogRedirect("/admin/login", request, {});
    if (!adminCan(admin.role, capability)) return catalogRedirect("/admin", request, { error: "forbidden" });
    const destination = await run(admin.id, await request.formData());
    if (typeof destination === "string") return catalogRedirect(destination, request, { saved: "1" });
    return catalogRedirect(destination.redirectTo, request, destination.params);
  } catch (error) {
    if (error instanceof CatalogError) return catalogRedirect(error.redirectTo, request, { error: error.code });
    console.error("Catalog request failed");
    return catalogRedirect("/admin", request, { error: "unavailable" });
  }
}
