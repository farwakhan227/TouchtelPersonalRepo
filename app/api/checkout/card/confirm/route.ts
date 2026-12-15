import { convertGuest } from '@/lib/server/customers/guest-conversion';
import { checkoutErrorMessage } from "@/lib/orders/messages";
import { getDb } from "@/db";
import { orders } from "@/db/schema";
import { eq } from "drizzle-orm";
import { getCurrentCustomer } from "@/lib/server/customer-auth";
import { checkoutBinding, createOrder, loadCheckout, readCheckout } from "@/lib/server/orders/checkout";
import { OrderError } from "@/lib/server/orders/errors";
import { grantOrderAccess, ORDER_ACCESS_COOKIE, rememberOrderAccess } from "@/lib/server/payments/etransfer";
import { attachOrderNumberToPayment, readCardPaymentIntent, refundCardPaymentIntent } from "@/lib/server/payments/stripe";
import { NextResponse } from "next/server";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  let body: Record<string, unknown>;
  try {
    body = (await request.json()) as Record<string, unknown>;
  } catch {
    return NextResponse.json({ error: "unavailable", message: checkoutErrorMessage("unavailable") }, { status: 400 });
  }

  const paymentIntentId = String(body.paymentIntentId ?? "");
  let paidIntentId: string | null = null;
  try {
    const customer = await getCurrentCustomer();
    const intent = await readCardPaymentIntent(paymentIntentId);
    if (intent?.status === "succeeded") paidIntentId = intent.id;
    if (body.voucherCode && intent?.status === 'succeeded' && intent.currency === 'cad') {
      const [existing] = await getDb().select({ orderNumber: orders.orderNumber, totalCents: orders.totalCents, voucherCode: orders.voucherCode }).from(orders).where(eq(orders.providerPaymentId, intent.id)).limit(1);
      if (existing) {
        const parsed = readCheckout(body);
        const matches = parsed.paymentMethod === 'card' && parsed.voucherCode === existing.voucherCode && intent.amount === existing.totalCents && intent.checkout === await checkoutBinding(parsed.lines, existing.totalCents, existing.voucherCode);
        if (!matches) throw new OrderError('card-failed');
        return NextResponse.json({ orderNumber: existing.orderNumber });
      }
    }
    const priced = await loadCheckout(body);
    if (priced.checkout.paymentMethod !== "card") {
      return NextResponse.json({ error: "invalid-payment", message: checkoutErrorMessage("invalid-payment") }, { status: 400 });
    }
    const binding = await checkoutBinding(priced.checkout.lines, priced.charges.totalCents, priced.checkout.voucherCode);
    const confirmed = intent?.status === "succeeded" && intent.currency === "cad" && intent.amount === priced.charges.totalCents && intent.checkout === binding;
    if (!intent || !confirmed) {
      if (intent?.status === "succeeded") await refundUnappliedCardPayment(intent.id);
      return NextResponse.json({ error: "card-failed", message: checkoutErrorMessage("card-failed") }, { status: 402 });
    }
    try {
      const placed = await createOrder(body, customer?.id ?? null, {
        method: "card",
        status: "paid",
        provider: "stripe",
        providerPaymentId: intent.id,
        expectedTotalCents: intent.amount,
        expectedBinding: binding,
      });
      const orderNumber = placed.orderNumber;
      const attached = await attachOrderNumberToPayment(intent.id, orderNumber);
      if (!attached) console.error("Stripe order number could not be attached");
      const response = NextResponse.json({ orderNumber });
      let accountUrl: string | undefined;
      if (!placed.reused) {
        if (!customer) { try { accountUrl = (await convertGuest('order', orderNumber, response, request)).accountUrl; } catch { console.error('Guest conversion failed'); } }
        try {
          const token = await grantOrderAccess(orderNumber);
          if (token) {
            const existing = request.headers.get("cookie")?.match(new RegExp(`(?:^|; )${ORDER_ACCESS_COOKIE}=([^;]*)`))?.[1] ?? "";
            rememberOrderAccess(response, customer ? decodeURIComponent(existing) : "", token);
          }
        } catch {
          console.error("Order access grant failed");
        }
      }
      if (!accountUrl) return response;
      const next = NextResponse.json({ orderNumber, accountUrl });
      for (const cookie of response.headers.getSetCookie()) next.headers.append("set-cookie", cookie);
      return next;
    } catch (error) {
      throw error;
    }
  } catch (error) {
    if (paidIntentId) { try { await refundUnappliedCardPayment(paidIntentId); } catch { console.error("Card refund could not be checked"); } }
    if (error instanceof OrderError) {
      const status = error.code === "insufficient-stock" || error.code === "unavailable-product" ? 409 : 400;
      return NextResponse.json({ error: error.code, message: checkoutErrorMessage(error.code) }, { status });
    }
    console.error("Card payment confirmation failed");
    return NextResponse.json({ error: "card-unconfirmed", message: checkoutErrorMessage("card-unconfirmed") }, { status: 400 });
  }
}

async function refundUnappliedCardPayment(paymentIntentId: string) {
  const [existing] = await getDb()
    .select({ id: orders.id })
    .from(orders)
    .where(eq(orders.providerPaymentId, paymentIntentId))
    .limit(1);
  if (existing) return;
  const refunded = await refundCardPaymentIntent(paymentIntentId);
  if (!refunded) console.error("A succeeded card payment has no order and could not be refunded automatically");
}
