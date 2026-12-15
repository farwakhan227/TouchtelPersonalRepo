import { PriceBreakdown, DiscountSummary } from '@/components/catalog/sale-pricing';
import { PaymentInstructions } from "@/components/orders/payment-instructions";
import { EtransferProofForm } from "@/components/orders/etransfer-proof-form";
import { formatTorontoDateTime } from "@/lib/admin/calendar-date";
import { formatCents } from "@/lib/server/catalog/text";
import { getPublicOrder } from "@/lib/server/orders/admin";
import { etransferConfig } from "@/lib/server/payments/config";
import { proofCustomerLabel, viewerEtransferProof } from "@/lib/server/payments/etransfer";
import { fulfillmentStatusLabels, paymentMethodLabels, paymentStatusLabels, type FulfillmentStatus, type PaymentMethod, type PaymentStatus } from "@/lib/orders/status";
import { SiteFooter } from "@/components/site/site-footer";
import { SiteHeader } from "@/components/site/site-header";
import { noIndexMetadata } from "@/lib/seo";
import type { Metadata } from "next";
import { notFound } from "next/navigation";

export const dynamic = "force-dynamic";

export const metadata: Metadata = { title: "Order confirmation | TouchTel", ...noIndexMetadata };

function formatWhen(value: string) {
  return formatTorontoDateTime(value);
}

export default async function OrderConfirmationPage({ params }: { params: Promise<{ orderNumber: string }> }) {
  const { orderNumber } = await params;
  const result = await getPublicOrder(decodeURIComponent(orderNumber));
  if (!result) notFound();
  const { order, items } = result;
  const address = [order.addressLine1, order.addressLine2, order.city, order.region, order.postalCode, order.country].filter(Boolean);
  const config = etransferConfig();
  const proofView = order.paymentMethod === "etransfer" ? await viewerEtransferProof(order.orderNumber) : null;
  const proof = proofView?.accessible ? proofView.proof : null;
  const canSubmit = Boolean(proofView?.accessible) && order.paymentStatus !== "paid" && proof?.reviewStatus !== "submitted" && proof?.reviewStatus !== "approved";
  return (
    <>
      <SiteHeader active="Shop" />
      <main id="main" className="container commerce-page">
        <nav className="breadcrumbs" aria-label="Breadcrumb">
          <a href="/">Home</a>
          <span>›</span>
          <span aria-current="page">Order confirmation</span>
        </nav>
        <div className="commerce-heading">
          <div>
            <span className="commerce-eyebrow">ORDER RECEIVED</span>
            <h1>Thank you, {order.customerName}</h1>
            <p>Your order {order.orderNumber} was placed on {formatWhen(order.createdAt)}.</p>
          </div>
        </div>
        <div className="commerce-layout">
          <section className="commerce-panel">
            <h2>Items</h2>
            <div className="order-lines">
              {items.map((item) => (
                <div key={item.id}>
                  <span>
                    {item.imageUrl ? <img src={item.imageUrl} alt="" width={64} height={64} /> : null}
                    {item.productName}
                    <small>
                      {item.sku} · Quantity: {item.quantity} · {formatCents(item.unitPriceCents)} each
                    </small>
                  </span>
                  <span><PriceBreakdown priceCents={item.unitPriceCents} originalPriceCents={item.originalUnitPriceCents} quantity={item.quantity}/>{item.voucherDiscountCents > 0 && <small>Voucher: −{formatCents(item.voucherDiscountCents)} · Final {formatCents(item.lineTotalCents)}</small>}</span>
                </div>
              ))}
            </div>
            <h2>Delivery address</h2>
            <p>{address.join(", ")}</p>
          </section>
          <aside className="commerce-summary">
            <h2>Order {order.orderNumber}</h2>
            <DiscountSummary lines={items.map(item => ({ priceCents: item.unitPriceCents, originalPriceCents: item.originalUnitPriceCents, quantity: item.quantity }))}/>
            <dl>{order.voucherCode && <div><dt>Voucher {order.voucherCode} ({order.voucherPercent}%)</dt><dd>−{formatCents(order.voucherDiscountCents)}</dd></div>}
              <div>
                <dt>Status</dt>
                <dd>{fulfillmentStatusLabels[order.fulfillmentStatus as FulfillmentStatus] ?? order.fulfillmentStatus}</dd>
              </div>
              <div>
                <dt>Payment</dt>
                <dd>{paymentStatusLabels[order.paymentStatus as PaymentStatus] ?? order.paymentStatus}</dd>
              </div>
              <div>
                <dt>Payment method</dt>
                <dd>{paymentMethodLabels[order.paymentMethod as PaymentMethod] ?? order.paymentMethod}</dd>
              </div>
              <div>
                <dt>Subtotal</dt>
                <dd>{formatCents(order.subtotalCents)}</dd>
              </div>
              <div>
                <dt>Delivery</dt>
                <dd>{formatCents(order.deliveryCents)}</dd>
              </div>
              <div>
                <dt>Tax</dt>
                <dd>{formatCents(order.taxCents)}</dd>
              </div>
              <div className="commerce-total">
                <dt>Total</dt>
                <dd>{formatCents(order.totalCents)} <small>CAD</small></dd>
              </div>
            </dl>
            <PaymentInstructions
              method={String(order.paymentMethod)}
              status={String(order.paymentStatus)}
              orderNumber={order.orderNumber}
              amountCents={order.totalCents}
              etransferEmail={config?.email ?? null}
              businessName={config?.businessName ?? null}
            />
            {order.paymentMethod === "etransfer" ? <p>Payment method: E-Transfer</p> : null}
            {order.paymentMethod === "etransfer" && proof ? <p>Amount submitted: {formatCents(proof.amountCents)} CAD</p> : null}
            {order.paymentMethod === "etransfer" ? <p>Review status: {proofCustomerLabel(proof?.reviewStatus ?? null)}</p> : null}
            {proof?.reviewStatus === "rejected" && proof.reviewNote ? <p>{proof.reviewNote}</p> : null}
            {canSubmit ? (
              <EtransferProofForm
                orderNumber={order.orderNumber}
                label={proof?.reviewStatus === "rejected" ? "Submit new proof" : "I have sent the E-Transfer"}
                defaultEmail=""
                totalCents={order.totalCents}
              />
            ) : null}
            <a className="button checkout-action" href="/shop">Continue shopping</a>
          </aside>
        </div>
      </main>
      <SiteFooter />
    </>
  );
}
