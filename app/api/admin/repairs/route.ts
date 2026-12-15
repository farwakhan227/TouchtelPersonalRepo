import { revalidatePath } from "next/cache";
import { canEditOrderDetails } from "@/lib/admin/permissions";
import { requireApiCapability } from "@/lib/server/admin/access";
import { deleteAdminRepair, updateAdminRepair } from "@/lib/server/repairs/bookings";
import { RepairError } from "@/lib/server/repairs/errors";
import { adminURL, adminRedirect } from "@/lib/server/admin/redirect";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  const form = await request.formData();
  const repairId = String(form.get("repairId") ?? "");
  const action = String(form.get("_action") ?? "update");
  const detailPath = /^[A-Za-z0-9-]{36}$/.test(repairId) ? `/admin/repairs/${repairId}` : "/admin/repairs";
  try {
    const gate = await requireApiCapability(request, "repairs");
    if (gate.denied || !gate.admin) return gate.denied;
    if (action === "delete") {
      if (!canEditOrderDetails(gate.admin.role)) return adminRedirect(adminURL("/admin?error=forbidden", request));
      const destination = await deleteAdminRepair(repairId, gate.admin);
      revalidatePath(destination);
      revalidatePath("/admin/repairs");
      const url = adminURL(destination, request);
      url.searchParams.set("saved", "deleted");
      return adminRedirect(url);
    }
    const destination = await updateAdminRepair(form, gate.admin);
    revalidatePath(destination);
    revalidatePath("/admin/repairs");
    const url = adminURL(destination, request);
    url.searchParams.set("saved", "1");
    return adminRedirect(url);
  } catch (error) {
    const code = error instanceof RepairError ? error.code : "unavailable";
    if (!(error instanceof RepairError)) console.error("Repair update failed");
    if (code === "forbidden") return adminRedirect(adminURL("/admin?error=forbidden", request));
    const url = adminURL(code === "not-found" ? "/admin/repairs" : detailPath, request);
    url.searchParams.set("error", code);
    return adminRedirect(url);
  }
}
