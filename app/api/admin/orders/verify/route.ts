import { requireApiCapability } from "@/lib/server/admin/access";
import { verifyAdminCardPayment } from "@/lib/server/orders/admin";
import { OrderError } from "@/lib/server/orders/errors";
import { adminURL, adminRedirect } from "@/lib/server/admin/redirect";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  const formData = await request.formData();
  const orderId = String(formData.get("orderId") ?? "");
  const detailPath = /^[A-Za-z0-9-]{1,80}$/.test(orderId) ? `/admin/orders/${orderId}` : "/admin/orders";

  try {
    const gate = await requireApiCapability(request, "payments");
    if (gate.denied || !gate.admin) return gate.denied;
    await verifyAdminCardPayment(orderId);
    const url = adminURL(detailPath, request);
    url.searchParams.set("verified", "1");
    return adminRedirect(url);
  } catch (error) {
    const code = error instanceof OrderError ? error.code : "unavailable";
    if (!(error instanceof OrderError)) console.error("Stripe verification failed");
    const path = code === "not-found" ? "/admin/orders" : detailPath;
    const url = adminURL(path, request);
    url.searchParams.set("error", code);
    return adminRedirect(url);
  }
}
