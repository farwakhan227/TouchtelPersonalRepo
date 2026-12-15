import { PriceBreakdown, DiscountSummary } from '@/components/catalog/sale-pricing';
import { PaymentInstructions } from "@/components/orders/payment-instructions";
import { formatTorontoDateTime } from "@/lib/admin/calendar-date";
import { formatCents } from "@/lib/server/catalog/text";
import {
  fulfillmentStatusLabels,
  paymentMethodLabels,
  paymentStatusLabels,
  type FulfillmentStatus,
  type PaymentMethod,
  type PaymentStatus,
} from "@/lib/orders/status";
import type { CustomerOrder, CustomerOrderItem } from "@/lib/server/customers/orders";

const steps: Array<{ status: Exclude<FulfillmentStatus, "cancelled">; label: string }> = [
  { status: "pending", label: "Received" },
  { status: "confirmed", label: "Confirmed" },
  { status: "processing", label: "Preparing" },
  { status: "ready", label: "Ready" },
  { status: "shipped", label: "Shipped" },
  { status: "completed", label: "Complete" },
];

const statusCopy: Record<FulfillmentStatus, string> = {
  pending: "We have received your order.",
  confirmed: "Your order is confirmed.",
  processing: "We are preparing your order.",
  ready: "Your order is ready.",
  shipped: "Your order is on the way.",
  completed: "Your order is complete.",
  cancelled: "This order was cancelled.",
};

export function formatOrderWhen(value: string) {
  const iso = value.includes("T") ? value : `${value.replace(" ", "T")}Z`;
  return formatTorontoDateTime(iso);
}

export function OrderStatusTrack({ status }: { status: FulfillmentStatus }) {
  const current = steps.findIndex((step) => step.status === status);
  return (
    <section className="status-panel" aria-label="Order status">
      <p className={status === "cancelled" ? "status-cancelled" : "status-current"}>{statusCopy[status]}</p>
      <ol className="status-track">
        {steps.map((step, index) => {
          const state = status === "cancelled" ? "" : index < current ? "done" : index === current ? "current" : "";
          return (
            <li key={step.status} className={state} aria-current={state === "current" ? "step" : undefined}>
              <span>{index + 1}</span>
              {step.label}
            </li>
          );
        })}
      </ol>
    </section>
  );
}

export function OrderDocument({
  order,
  items,
  receipt = false,
  etransferEmail = null,
  businessName = null,
  proofLabel = null,
  rejectionReason = null,
  submittedAmountCents = null,
}: {
  order: CustomerOrder;
  items: CustomerOrderItem[];
  receipt?: boolean;
  etransferEmail?: string | null;
  businessName?: string | null;
  proofLabel?: string | null;
  rejectionReason?: string | null;
  submittedAmountCents?: number | null;
}) {
  const address = [order.addressLine1, order.addressLine2, order.city, order.region, order.postalCode, order.country].filter(Boolean);
  return (
    <article className={receipt ? "receipt-sheet" : "order-document"}>
      {receipt ? (
        <header className="receipt-brand">
          <p>TouchTel / Fix Your Phone</p>
          <h1>Receipt</h1>
        </header>
      ) : null}
      <dl className="order-meta">
        <div><dt>Order number</dt><dd>{order.orderNumber}</dd></div>
        <div><dt>Date</dt><dd>{formatOrderWhen(order.createdAt)}</dd></div>
        <div><dt>Status</dt><dd>{fulfillmentStatusLabels[order.fulfillmentStatus]}</dd></div>
        <div><dt>Payment</dt><dd>{paymentStatusLabels[order.paymentStatus]}</dd></div>
        <div><dt>Payment method</dt><dd>{paymentMethodLabels[order.paymentMethod]}</dd></div>
        {order.paymentMethod === "etransfer" && typeof submittedAmountCents === "number" ? <div><dt>Amount submitted</dt><dd>{formatCents(submittedAmountCents)} CAD</dd></div> : null}
        {order.paymentMethod === "etransfer" && proofLabel ? <div><dt>Review status</dt><dd>{proofLabel}</dd></div> : null}
      </dl>
      {order.paymentMethod === "etransfer" && rejectionReason ? <p>{`Payment review: ${rejectionReason}`}</p> : null}
      <section>
        <h2>Customer</h2>
        <p>{order.customerName}</p>
        <p>{order.customerEmail}</p>
        <p>{order.customerPhone}</p>
      </section>
      <section>
        <h2>Delivery address</h2>
        <p>{address.join(", ")}</p>
      </section>
      <table className="order-items">
        <thead>
          <tr>
            <th>Item</th>
            <th>Qty</th>
            <th>Price</th>
            <th>Total</th>
          </tr>
        </thead>
        <tbody>
          {items.map((item) => (
            <tr key={item.id}>
              <td>
                <div className="order-item">
                  {item.imageUrl ? <img src={item.imageUrl} alt="" /> : null}
                  <span>
                    <strong>{item.productName}</strong>
                    <small>{item.sku}</small>
                  </span>
                </div>
              </td>
              <td>{item.quantity}</td>
              <td><PriceBreakdown priceCents={item.unitPriceCents} originalPriceCents={item.originalUnitPriceCents}/></td>
              <td>{formatCents(item.lineTotalCents)}{Boolean(item.voucherDiscountCents) && <small>Voucher: −{formatCents(item.voucherDiscountCents!)}</small>}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <DiscountSummary lines={items.map(item => ({ priceCents: item.unitPriceCents, originalPriceCents: item.originalUnitPriceCents, quantity: item.quantity }))}/>
      <dl className="order-totals">
        {order.voucherCode && <div><dt>Voucher {order.voucherCode} ({order.voucherPercent}%)</dt><dd>−{formatCents(order.voucherDiscountCents ?? 0)}</dd></div>}
        <div><dt>Subtotal</dt><dd>{formatCents(order.subtotalCents)}</dd></div>
        <div><dt>Delivery</dt><dd>{formatCents(order.deliveryCents)}</dd></div>
        <div><dt>Tax</dt><dd>{formatCents(order.taxCents)}</dd></div>
        <div><dt>Total</dt><dd>{formatCents(order.totalCents)} CAD</dd></div>
      </dl>
      <PaymentInstructions method={order.paymentMethod} status={order.paymentStatus} orderNumber={order.orderNumber} amountCents={order.totalCents} etransferEmail={etransferEmail} businessName={businessName} />
    </article>
  );
}
