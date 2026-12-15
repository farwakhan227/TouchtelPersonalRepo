import { convertGuest } from '@/lib/server/customers/guest-conversion';
import { getCurrentCustomer } from "@/lib/server/customer-auth";
import { createOrder, loadCheckout } from "@/lib/server/orders/checkout";
import { OrderError } from "@/lib/server/orders/errors";
import { grantOrderAccess, ORDER_ACCESS_COOKIE, rememberOrderAccess, storeCheckoutEtransfer } from "@/lib/server/payments/etransfer";
import { collectEtransferSubmission, type PreparedEtransfer } from "@/lib/server/payments/etransfer-upload";
import { NextResponse } from "next/server";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  const contentType = request.headers.get("content-type") ?? "";
  let body: unknown;
  let etransferForm: FormData | null = null;
  try {
    if (contentType.includes("multipart/form-data")) {
      etransferForm = await request.formData();
      body = JSON.parse(String(etransferForm.get("checkout") ?? ""));
    } else {
      body = await request.json();
    }
  } catch {
    return NextResponse.json({ error: "unavailable" }, { status: 400 });
  }

  try {
    const customer = await getCurrentCustomer();
    const method = body && typeof body === "object" ? (body as { paymentMethod?: unknown }).paymentMethod : null;
    let prepared: PreparedEtransfer | null = null;
    let expectedEtransferTotal: number | undefined;
    if (method === "etransfer") {
      if (!etransferForm) throw new OrderError("proof-type");
      const priced = await loadCheckout(body);
      expectedEtransferTotal = priced.charges.totalCents;
      prepared = await collectEtransferSubmission(etransferForm, priced.charges.totalCents, priced.checkout.customerName, "checkout");
    }
    const placed = await createOrder(body, customer?.id ?? null, undefined, expectedEtransferTotal);
    if (prepared) await storeCheckoutEtransfer(placed.orderNumber, prepared);
    const response = NextResponse.json({ orderNumber: placed.orderNumber });
    if (placed.reused) return response;
    let accountUrl: string | undefined;
    if (!customer) { try { accountUrl = (await convertGuest('order', placed.orderNumber, response, request)).accountUrl; } catch { console.error('Guest conversion failed'); } }
    try {
      const token = await grantOrderAccess(placed.orderNumber);
      if (token) {
        const existing = request.headers.get("cookie")?.match(new RegExp(`(?:^|; )${ORDER_ACCESS_COOKIE}=([^;]*)`))?.[1] ?? "";
        rememberOrderAccess(response, customer ? decodeURIComponent(existing) : "", token);
      }
    } catch {
      console.error("Order access grant failed");
    }
    if (!accountUrl) return response;
    const next = NextResponse.json({ orderNumber: placed.orderNumber, accountUrl });
    for (const cookie of response.headers.getSetCookie()) next.headers.append("set-cookie", cookie);
    return next;
  } catch (error) {
    if (error instanceof OrderError) {
      const status = error.code === "insufficient-stock" || error.code === "unavailable-product" ? 409 : 400;
      return NextResponse.json({ error: error.code, ...(error.totalCents == null ? {} : { totalCents: error.totalCents }) }, { status });
    }
    console.error("Checkout failed");
    return NextResponse.json({ error: "unavailable" }, { status: 500 });
  }
}
