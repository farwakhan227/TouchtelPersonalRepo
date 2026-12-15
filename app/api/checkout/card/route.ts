import { loadCheckout, checkoutBinding } from "@/lib/server/orders/checkout";
import { OrderError } from "@/lib/server/orders/errors";
import { StripeConfigError, stripeConfig } from "@/lib/server/payments/config";
import { createCardPaymentIntent } from "@/lib/server/payments/stripe";
import { checkoutErrorMessage } from "@/lib/orders/messages";
import { NextResponse } from "next/server";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "unavailable" }, { status: 400 });
  }
  try {
    const priced = await loadCheckout(body);
    if (priced.checkout.paymentMethod !== "card") {
      return NextResponse.json({ error: "invalid-payment", message: checkoutErrorMessage("invalid-payment") }, { status: 400 });
    }
    if (!stripeConfig()) {
      return NextResponse.json({ error: "card-unavailable", message: checkoutErrorMessage("card-unavailable") }, { status: 400 });
    }
    const intent = await createCardPaymentIntent(priced.charges.totalCents, await checkoutBinding(priced.checkout.lines, priced.charges.totalCents, priced.checkout.voucherCode));
    if (!intent) {
      return NextResponse.json({ error: "card-unavailable", message: checkoutErrorMessage("card-unavailable") }, { status: 400 });
    }
    return NextResponse.json({ clientSecret: intent.clientSecret });
  } catch (error) {
    if (error instanceof StripeConfigError) console.error(error.message);
    if (error instanceof OrderError) {
      const status = error.code === "insufficient-stock" || error.code === "unavailable-product" ? 409 : 400;
      return NextResponse.json({ error: error.code, message: checkoutErrorMessage(error.code) }, { status });
    }
    console.error("Card payment could not start");
    return NextResponse.json({ error: "unavailable", message: checkoutErrorMessage("unavailable") }, { status: 500 });
  }
}
