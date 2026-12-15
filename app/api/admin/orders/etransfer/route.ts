import { requireApiCapability } from "@/lib/server/admin/access";
import { OrderError } from "@/lib/server/orders/errors";
import { reviewEtransferProof } from "@/lib/server/payments/etransfer";
import { adminURL, adminRedirect } from "@/lib/server/admin/redirect";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  const formData = await request.formData();
  const orderId = String(formData.get("orderId") ?? "");
  const action = String(formData.get("action") ?? "");
  const detailPath = /^[A-Za-z0-9-]{1,80}$/.test(orderId) ? `/admin/orders/${orderId}` : "/admin/orders";
  try {
    const gate = await requireApiCapability(request, "payments");
    if (gate.denied || !gate.admin) return gate.denied;
    if (action !== "approve" && action !== "reject") throw new OrderError("proof-fields");
    await reviewEtransferProof(orderId, action, gate.admin.id, String(formData.get("reviewNote") ?? ""));
    const url = adminURL(detailPath, request);
    url.searchParams.set("saved", "1");
    return adminRedirect(url);
  } catch (error) {
    const code = error instanceof OrderError ? error.code : "unavailable";
    if (!(error instanceof OrderError)) console.error("E-Transfer review failed");
    const url = adminURL(code === "not-found" ? "/admin/orders" : detailPath, request);
    url.searchParams.set("error", code);
    return adminRedirect(url);
  }
}
