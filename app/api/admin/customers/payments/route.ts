import { requireApiCapability } from "@/lib/server/admin/access";
import { adminRedirect, adminURL } from "@/lib/server/admin/redirect";
import { adminRequestOriginAllowed } from "@/lib/server/admin/request-origin";
import { recordStorePayment } from "@/lib/server/customers/store";
import { OrderError } from "@/lib/server/orders/errors";

export const dynamic = "force-dynamic";

function returnPath(value: FormDataEntryValue | null) {
  const path = String(value ?? "");
  if (!/^\/admin\/(customers|orders)\/[A-Za-z0-9-]{36}$/.test(path)) return "/admin/customers";
  return path;
}

function centsFromDollars(value: string) {
  if (!/^\d{1,7}(\.\d{1,3})?$/.test(value)) return null;
  const [whole, fraction = ""] = value.split(".");
  return Number(whole) * 1000 + Number(fraction.padEnd(3, "0").slice(0, 3));
}

export async function POST(request: Request) {
  const formData = await request.formData();
  const destination = returnPath(formData.get("returnTo"));
  const fail = (code: string) => {
    const url = adminURL(destination, request);
    url.searchParams.set("error", code);
    return adminRedirect(url);
  };
  if (!adminRequestOriginAllowed(request)) return fail("origin");
  try {
    const gate = await requireApiCapability(request, "orders");
    if (gate.denied || !gate.admin) return gate.denied;
    const amountCents = centsFromDollars(String(formData.get("amount") ?? "").trim());
    if (amountCents == null) throw new OrderError("invalid-payment");
    const note = String(formData.get("note") ?? "").trim().slice(0, 500);
    await recordStorePayment(String(formData.get("orderId") ?? ""), String(formData.get("method") ?? ""), amountCents, note || null);
    const url = adminURL(destination, request);
    url.searchParams.set("saved", "payment");
    return adminRedirect(url);
  } catch (error) {
    const code = error instanceof OrderError ? (error.code === "invalid-payment" ? "balance" : error.code) : "unavailable";
    if (!(error instanceof OrderError)) console.error("Customer payment failed");
    return fail(code);
  }
}
