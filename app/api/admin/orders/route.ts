import { canEditOrderDetails, canManagePayments } from "@/lib/admin/permissions";
import { requireApiCapability } from "@/lib/server/admin/access";
import { deleteAdminOrderItem, deleteAdminWalkInSale, getAdminOrder, updateAdminOrder } from "@/lib/server/orders/admin";
import { OrderError } from "@/lib/server/orders/errors";
import { adminURL, adminRedirect } from "@/lib/server/admin/redirect";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  const formData = await request.formData();
  const orderId = String(formData.get("orderId") ?? "");
  const action = String(formData.get("_action") ?? "update");
  const detailPath = /^[A-Za-z0-9-]{1,80}$/.test(orderId) ? `/admin/orders/${orderId}` : "/admin/orders";

  try {
    const gate = await requireApiCapability(request, "orders");
    if (gate.denied || !gate.admin) return gate.denied;
    if (action === "delete") {
      if (!canEditOrderDetails(gate.admin.role)) return adminRedirect(adminURL("/admin?error=forbidden", request));
      const destination = await deleteAdminWalkInSale(orderId, gate.admin.id, gate.admin.role);
      const url = adminURL(destination, request);
      url.searchParams.set("saved", "deleted");
      return adminRedirect(url);
    }
    if (action === "delete-item") {
      if (!canEditOrderDetails(gate.admin.role)) return adminRedirect(adminURL("/admin?error=forbidden", request));
      const itemId = String(formData.get("itemId") ?? "");
      const destination = await deleteAdminOrderItem(orderId, itemId, gate.admin.id, gate.admin.role);
      const url = adminURL(destination, request);
      url.searchParams.set("saved", "item-deleted");
      return adminRedirect(url);
    }
    if (!canManagePayments(gate.admin.role)) {
      const current = await getAdminOrder(orderId);
      if (current && String(formData.get("paymentStatus") ?? "") !== current.order.paymentStatus) {
        return adminRedirect(adminURL("/admin?error=forbidden", request));
      }
    }
    const destination = await updateAdminOrder(formData, gate.admin.id, gate.admin.role);
    const url = adminURL(destination, request);
    url.searchParams.set("saved", "1");
    return adminRedirect(url);
  } catch (error) {
    const code = error instanceof OrderError ? error.code : "unavailable";
    if (!(error instanceof OrderError)) console.error("Order update failed");
    const path = code === "not-found" || code === "forbidden" ? "/admin/orders" : detailPath;
    const url = adminURL(path, request);
    url.searchParams.set("error", code);
    return adminRedirect(url);
  }
}
