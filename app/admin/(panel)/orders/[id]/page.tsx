import {
  fulfillmentStatusLabels,
  fulfillmentStatuses,
  paymentMethodLabels,
  paymentStatusLabels,
  paymentStatuses,
  walkInPaymentLabels,
  walkInPaymentSummary,
  type FulfillmentStatus,
  type PaymentMethod,
  type PaymentStatus,
} from "@/lib/orders/status";
import { formatTorontoCalendarDay, formatTorontoDateTime, torontoDateOf } from "@/lib/admin/calendar-date";
import { canEditOrderDetails, canManagePayments } from "@/lib/admin/permissions";
import { centsToInput, formatCents } from "@/lib/server/catalog/text";
import { getCurrentAdmin } from "@/lib/server/admin-auth";
import { redirectToPublicPage } from "@/lib/server/admin/redirect";
import { getAdminOrder } from "@/lib/server/orders/admin";
import { invoiceFooters } from "@/lib/server/catalog/settings";
import { contact } from "@/lib/contact";
import { AdminConfirmDelete } from "@/components/admin/admin-confirm-delete";
import { PrintInvoiceButton } from "@/components/admin/print-invoice";
import { buildSaleInvoice } from "@/lib/admin/invoice";
import { AdminFlashToast } from "@/components/admin/admin-flash-toast";
import { etransferConfig } from "@/lib/server/payments/config";
import { etransferAmountMatchLabel, latestEtransferProof, proofCustomerLabel } from "@/lib/server/payments/etransfer";
import type { Metadata } from "next";
import { Fragment } from "react";
import Link from "next/link";
import { notFound } from "next/navigation";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Order · Admin" };

const messages: Record<string, string> = {
  "invalid-status": "Choose a valid fulfillment status and payment status.",
  "card-payment-locked": "Card payment status is confirmed by Stripe and cannot be changed here.",
  "etransfer-payment-locked": "E-Transfer payment status changes when the proof is approved or rejected.",
  "stripe-missing": "This order has no Stripe payment to verify.",
  "stripe-unavailable": "Stripe test keys are not configured, so this payment cannot be verified.",
  "stripe-not-found": "Stripe could not find this payment. Payment status was not changed.",
  "stripe-mismatch": "The Stripe payment amount or currency does not match this order. Payment status was not changed.",
  "proof-fields": "Enter a short reason before rejecting this proof.",
  "proof-pending": "There is no E-Transfer proof waiting for review.",
  "invalid-payment": "Only an E-Transfer order can be reviewed here.",
  unavailable: "The order could not be saved. Refresh and try again.",
  "insufficient-stock": "This cancelled order cannot be reopened because there is not enough stock to reserve the items again.",
  "walk-in-payment-locked": "This in-store payment was collected at sale and cannot be changed here.",
  balance: "Enter an amount from $0.01 up to the remaining balance.",
  origin: "The payment could not be saved from this page. Refresh and try again.",
  "invalid-email": "Enter a valid email address, or leave it blank.",
  "invalid-sale-date": "Choose a valid order date.",
  "invalid-total": "Enter money amounts such as 19.99.",
  "last-item": "Keep at least one item on the order. Cancel or delete the sale instead.",
  forbidden: "You do not have permission to remove items from this order.",
};

const adminPaymentMethodLabels: Record<PaymentMethod, string> = {
  ...paymentMethodLabels,
  card: "Credit / Debit Card",
};

const stripeStatusLabels: Record<string, string> = {
  succeeded: "Succeeded",
  processing: "Processing",
  canceled: "Canceled",
  requires_payment_method: "Failed",
  requires_action: "Action required",
  requires_confirmation: "Pending",
  requires_capture: "Pending",
};

const cardBrandLabels: Record<string, string> = {
  visa: "Visa",
  mastercard: "Mastercard",
  amex: "Amex",
  discover: "Discover",
  diners: "Diners",
  jcb: "JCB",
  unionpay: "UnionPay",
};

function providerLabel(value: string | null) {
  if (value === "stripe") return "Stripe";
  if (value === "card-machine") return "Card machine";
  if (!value) return "Not set";
  return value;
}

function formatWhen(value: string) {
  return formatTorontoDateTime(value);
}

function formatPaymentWhen(value: string) {
  if (/^\d{4}-\d{2}-\d{2}$/.test(value)) return formatTorontoCalendarDay(value);
  return formatWhen(value);
}

export default async function AdminOrderDetailPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ error?: string; saved?: string; verified?: string; print?: string }>;
}) {
  const { id } = await params;
  const query = await searchParams;
  const result = await getAdminOrder(id);
  if (!result) notFound();
  const { order, items, history, payments } = result;
  const walkIn = order.source === "walk-in";
  const paidCents = walkIn ? payments.reduce((sum, payment) => sum + payment.amountCents, 0) : 0;
  const pendingCents = walkIn ? Math.max(0, order.totalCents - paidCents) : 0;
  const isShipping = order.customerNote?.startsWith("[Fulfillment: Shipping]") ?? false;
  const admin = await getCurrentAdmin();
  if (!admin) redirectToPublicPage("/admin/login");
  const canReviewPayments = canManagePayments(admin.role);
  const canEditDetails = canEditOrderDetails(admin.role);
  const error = query.error ? messages[query.error] : undefined;
  const etransfer = order.paymentMethod === "etransfer" ? await latestEtransferProof(order.id) : null;
  const etransferSettings = etransferConfig();
  const footers = walkIn ? await invoiceFooters() : null;
  const invoice = walkIn ? buildSaleInvoice({ order, items, payments, footer: footers?.salesInvoiceFooter }) : null;

  return (
    <div className={walkIn ? "admin-catalog sale-receipt" : "admin-catalog"}>
      <p className="no-print">
        <Link href="/admin/orders">Back to orders</Link>
      </p>
      {error ? (
        <p className="admin-notice admin-notice-error" role="alert">
          {error}
        </p>
      ) : null}
      {query.saved === "1" ? (
        <p className="admin-notice" role="status">
          Saved.
        </p>
      ) : null}
      {query.saved === "item-deleted" ? (
        <p className="admin-notice" role="status">
          Item removed. Totals and status history were updated.
        </p>
      ) : null}
      {query.saved === "sale" ? <AdminFlashToast message="Sale completed." tone="success" /> : null}
      {query.saved === "payment" ? (
        <p className="admin-notice" role="status">
          Payment recorded.
        </p>
      ) : null}
      {query.saved === "payment" ? (
        <p className="admin-notice" role="status">
          Payment recorded.
        </p>
      ) : null}
      <section className="admin-panel-card">
        <h2>{walkIn ? "Sale receipt" : "Order"} {order.orderNumber}</h2>
        <p>Source: {walkIn ? "Walk-in" : "Online"}</p>
        <p>Placed {formatWhen(order.createdAt)}</p>
        <p>
          {order.customerName}
          {order.customerEmail ? <><br />{order.customerEmail}</> : null}
          {order.customerPhone ? <><br />{order.customerPhone}</> : null}
        </p>
        {order.storeCustomerId ? <p className="no-print"><Link href={`/admin/customers/${order.storeCustomerId}`}>Open customer</Link></p> : null}
        {walkIn ? <p>In-store sale at {contact.address}</p> : order.paymentMethod === "cod" && !isShipping ? <>
          <p>Fulfillment: Store Pickup</p>
          <p>Payment: Cash on Pickup</p>
          <p>{contact.address}</p>
        </> : <p>
          {[order.addressLine1, order.addressLine2, order.city, order.region, order.postalCode, order.country].filter(Boolean).join(", ")}
        </p>}
        {order.customerNote ? <p>Customer note: {order.customerNote}</p> : null}
      </section>
      <section className="admin-panel-card">
        <h2>Payment Details</h2>
        {query.verified === "1" ? <p role="status">Checked with Stripe. Payment status was not changed.</p> : null}
        <dl className="payment-details">
          <dt>Order number</dt>
          <dd>{order.orderNumber}</dd>
          <dt>Payment method</dt>
          <dd>{walkIn ? walkInPaymentSummary(payments.map((payment) => payment.method)) || "Walk-in" : isShipping && order.paymentMethod === "cod" ? "Cash on Delivery" : adminPaymentMethodLabels[order.paymentMethod as PaymentMethod] ?? order.paymentMethod}</dd>
          <dt>Payment status</dt>
          <dd>{paymentStatusLabels[order.paymentStatus as PaymentStatus] ?? order.paymentStatus}</dd>
          <dt>Provider</dt>
          <dd>{providerLabel(order.paymentProvider)}</dd>
          <dt>{order.paymentStatus === "paid" ? "Amount paid" : "Amount"}</dt>
          <dd>{formatCents(order.totalCents)} {order.paymentCurrency}</dd>
          {order.paymentPaidAt || (order.paymentMethod === "card" && order.paymentStatus === "paid") ? (
            <>
              <dt>Payment date</dt>
              <dd>{formatWhen(order.paymentPaidAt ?? order.createdAt)}</dd>
            </>
          ) : null}
          {walkIn ? payments.map((payment) => (
            <Fragment key={payment.id}>
              <dt>{payment.method === "cash" || payment.method === "card" || payment.method === "etransfer" ? walkInPaymentLabels[payment.method] : payment.method}</dt>
              <dd>{formatCents(payment.amountCents)}{payment.providerPaymentId ? ` · ${payment.providerPaymentId}` : ""}{payment.note ? ` · ${payment.note}` : ""}</dd>
            </Fragment>
          )) : null}
          {order.paymentMethod === "card" && order.providerPaymentId ? (
            <>
              <dt>Stripe payment ID</dt>
              <dd>{order.providerPaymentId}</dd>
              <dt>Stripe status</dt>
              <dd>{order.stripeStatus ? stripeStatusLabels[order.stripeStatus] ?? "Not checked yet" : "Not checked yet"}</dd>
              {order.paymentVerifiedAt ? (
                <>
                  <dt>Last verified</dt>
                  <dd>{formatWhen(order.paymentVerifiedAt)}</dd>
                </>
              ) : null}
              {order.cardBrand && order.cardLast4 ? (
                <>
                  <dt>Card</dt>
                  <dd>{cardBrandLabels[order.cardBrand] ?? order.cardBrand} •••• {order.cardLast4}</dd>
                </>
              ) : null}
            </>
          ) : null}
        </dl>
        {canReviewPayments && order.paymentMethod === "card" && order.providerPaymentId ? (
          <form method="post" action="/api/admin/orders/verify">
            <input type="hidden" name="orderId" value={order.id} />
            <button className="admin-primary" type="submit">Verify with Stripe</button>
          </form>
        ) : null}
      </section>
      {!walkIn && order.paymentMethod === "etransfer" ? (
        <section className="admin-panel-card">
          <h2>E-Transfer Payment Details</h2>
          <div className="etransfer-review-layout">
            <div className="etransfer-review-proof">
              {etransfer ? <>
                <p>Payment proof</p>
                <img className="proof-preview" src={`/api/orders/${order.orderNumber}/etransfer-proof`} alt="E-Transfer payment proof" />
                <a href={`/api/orders/${order.orderNumber}/etransfer-proof`} target="_blank" rel="noopener noreferrer">View Full Proof</a>
              </> : <p>No transfer proof has been submitted.</p>}
            </div>
            <div className="etransfer-review-details">
          <dl className="payment-details">
            <dt>Order total</dt>
            <dd>{formatCents(order.totalCents)} {order.paymentCurrency}</dd>
            <dt>Amount paid</dt>
            <dd>{etransfer ? `${formatCents(etransfer.amountCents)} CAD` : "Not submitted"}</dd>
            <dt>Amount check</dt>
            <dd className={etransfer && etransfer.amountCents !== order.totalCents ? "amount-mismatch" : undefined}>
              {etransfer ? etransferAmountMatchLabel(etransfer.amountCents, order.totalCents) : "Not submitted"}
            </dd>
            <dt>Business E-Transfer email</dt>
            <dd>{etransferSettings?.email ?? "Not configured"}</dd>
            <dt>Review status</dt>
            <dd>{proofCustomerLabel(etransfer?.reviewStatus ?? null)}</dd>
            {etransfer ? (
              <>
                <dt>Payment date</dt>
                <dd>{formatPaymentWhen(etransfer.transferDate)}</dd>
                <dt>Payment email</dt>
                <dd>{etransfer.senderEmail ?? "Not provided"}</dd>
                <dt>Sender name</dt>
                <dd>{etransfer.senderName}</dd>
                <dt>Reference</dt>
                <dd>{etransfer.referenceNumber.trim() ? etransfer.referenceNumber : "Not provided"}</dd>
                <dt>Submitted</dt>
                <dd>{formatWhen(etransfer.submittedAt)}</dd>
                <dt>Note</dt>
                <dd>{etransfer.customerNote?.trim() ? etransfer.customerNote : "No note"}</dd>
              </>
            ) : null}
          </dl>
              {canReviewPayments && etransfer?.reviewStatus === "submitted" ? <>
                <form id="etransfer-reject" className="admin-form" method="post" action="/api/admin/orders/etransfer">
                  <input type="hidden" name="orderId" value={order.id} />
                  <input type="hidden" name="action" value="reject" />
                  <label htmlFor="etransfer-review-note">Rejection Reason</label>
                  <textarea id="etransfer-review-note" name="reviewNote" required minLength={3} maxLength={500} rows={3} placeholder="Amount does not match the order." />
                </form>
                <div className="admin-form-actions etransfer-review-actions">
                  <form method="post" action="/api/admin/orders/etransfer">
                    <input type="hidden" name="orderId" value={order.id} />
                    <input type="hidden" name="action" value="approve" />
                    <button className="admin-primary" type="submit">Approve Payment</button>
                  </form>
                  <button className="admin-quiet" type="submit" form="etransfer-reject">Reject Payment</button>
                </div>
              </> : null}
          {etransfer?.reviewStatus === "rejected" && etransfer.reviewNote ? <p>Customer-visible reason: {etransfer.reviewNote}</p> : null}

            </div>
          </div>
        </section>
      ) : null}
      <div className="admin-table-wrap">
        <table className="admin-table">
          <thead>
            <tr>
              <th>Item</th>
              <th>SKU</th>
              <th>Quantity</th>
              <th>Unit price</th>
              {walkIn ? <th>Tax</th> : null}
              <th>Line total</th>
              {canEditDetails && items.length > 1 && order.fulfillmentStatus !== "cancelled" ? (
                <th className="no-print">Actions</th>
              ) : null}
            </tr>
          </thead>
          <tbody>
            {items.map((item) => (
              <tr key={item.id}>
                <td>
                  <span className="admin-product-cell">
                    {item.imageUrl ? <img className="admin-thumb" src={item.imageUrl} alt="" /> : <span className="admin-thumb admin-thumb-empty" aria-hidden="true" />}
                    {item.productName}
                  </span>
                </td>
                <td>{item.sku}</td>
                <td>{item.quantity}</td>
                <td>{formatCents(item.unitPriceCents)}</td>
                {walkIn ? <td>{formatCents(item.taxCents)}</td> : null}
                <td>{formatCents(item.lineTotalCents)}{item.voucherDiscountCents > 0 && <small>Voucher: −{formatCents(item.voucherDiscountCents)}</small>}</td>
                {canEditDetails && items.length > 1 && order.fulfillmentStatus !== "cancelled" ? (
                  <td className="no-print">
                    <AdminConfirmDelete
                      action="/api/admin/orders"
                      fields={{ orderId: order.id, itemId: item.id, _action: "delete-item" }}
                      buttonLabel="Delete"
                      title="Remove this item?"
                      description={`Remove ${item.productName} (${item.sku}) × ${item.quantity} from this order? Stock will be restored and the change will appear in status history.`}
                      confirmLabel="Remove item"
                    />
                  </td>
                ) : null}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <section className="admin-panel-card">
        {order.voucherCode ? <p>Voucher {order.voucherCode} ({order.voucherPercent}%): −{formatCents(order.voucherDiscountCents)}</p> : null}
        {walkIn && !order.voucherCode && order.voucherDiscountCents > 0 ? (
          <>
            <p>Subtotal: {formatCents(order.subtotalCents + order.voucherDiscountCents)}</p>
            <p>Discount{order.voucherPercent ? ` (${order.voucherPercent}%)` : ""}: −{formatCents(order.voucherDiscountCents)}</p>
          </>
        ) : <p>Subtotal: {formatCents(order.subtotalCents)}</p>}
        {walkIn && order.deliveryCents === 0 ? null : <p>Delivery: {formatCents(order.deliveryCents)}</p>}
        <p>Tax: {formatCents(order.taxCents)}</p>
        <p>Total: {formatCents(order.totalCents)}</p>
        {walkIn ? <p>Paid: {formatCents(paidCents)}</p> : null}
        {walkIn ? <p>Pending: {formatCents(pendingCents)}</p> : null}
      </section>
      {walkIn && order.storeCustomerId && pendingCents > 0 && order.fulfillmentStatus !== "cancelled" ? (
        <form className="admin-form no-print" method="post" action="/api/admin/customers/payments">
          <input type="hidden" name="orderId" value={order.id} />
          <input type="hidden" name="returnTo" value={`/admin/orders/${order.id}`} />
          <h2>Record payment</h2>
          <p>Remaining balance: {formatCents(pendingCents)}. The sale is marked paid when the balance reaches $0.00.</p>
          <div className="admin-form-grid">
            <label>Amount
              <input name="amount" inputMode="decimal" required placeholder="0.00" />
            </label>
            <label>Method
              <select name="method" defaultValue="cash">
                <option value="cash">Cash</option>
                <option value="card">Card machine</option>
                <option value="etransfer">E-Transfer</option>
              </select>
            </label>
          </div>
          <label>Internal payment note
            <input name="note" maxLength={500} placeholder="Optional" />
          </label>
          <button className="admin-primary" type="submit">Record payment</button>
        </form>
      ) : null}
      <form className="admin-form no-print" method="post" action="/api/admin/orders">
        <input type="hidden" name="orderId" value={order.id} />
        <div className="admin-form-grid">
          {canEditDetails ? (
            <>
              <label>
                Order date
                <input name="orderDate" type="date" required defaultValue={torontoDateOf(order.createdAt)} />
              </label>
              <label>
                Customer name
                <input name="customerName" maxLength={120} defaultValue={order.customerName} />
              </label>
              <label>
                Customer email
                <input name="customerEmail" type="email" maxLength={180} defaultValue={order.customerEmail ?? ""} placeholder="Optional" />
              </label>
              <label>
                Customer phone
                <input name="customerPhone" maxLength={40} defaultValue={order.customerPhone ?? ""} placeholder="Optional" />
              </label>
              {walkIn ? (
                <>
                  <label>
                    Subtotal (CAD)
                    <input name="subtotal" inputMode="decimal" defaultValue={centsToInput(order.subtotalCents)} />
                  </label>
                  <label>
                    Tax (CAD)
                    <input name="tax" inputMode="decimal" defaultValue={centsToInput(order.taxCents)} />
                  </label>
                  <label>
                    Total (CAD)
                    <input name="total" inputMode="decimal" required defaultValue={centsToInput(order.totalCents)} />
                  </label>
                </>
              ) : null}
            </>
          ) : null}
          <label>
            Fulfillment status
            <select name="fulfillmentStatus" defaultValue={order.fulfillmentStatus}>
              {fulfillmentStatuses.map((status) => (
                <option key={status} value={status}>
                  {fulfillmentStatusLabels[status]}
                </option>
              ))}
            </select>
          </label>
          <label>
            Payment status
            {order.paymentMethod === "card" || walkIn || !canReviewPayments ? (
              <>
                <input type="hidden" name="paymentStatus" value={order.paymentStatus} />
                <span>
                  {paymentStatusLabels[order.paymentStatus as PaymentStatus] ?? order.paymentStatus}.
                  {walkIn
                    ? pendingCents > 0
                      ? " Use Record payment to add a later payment. This status cannot be changed here."
                      : " This in-store payment was collected at sale and cannot be changed here."
                    : order.paymentMethod === "card"
                    ? " Stripe confirms this payment. It cannot be marked paid here."
                    : " Payment changes are limited to administrators."}
                </span>
              </>
            ) : (
              <select name="paymentStatus" defaultValue={order.paymentStatus}>
                {paymentStatuses.map((status) => (
                  <option key={status} value={status}>
                    {paymentStatusLabels[status]}
                  </option>
                ))}
              </select>
            )}
          </label>
          <label className="field-wide">
            Internal note
            <textarea name="internalNote" rows={4} maxLength={2000} defaultValue={order.internalNote ?? ""} />
          </label>
        </div>
        <div className="admin-form-actions">
          <button className="admin-primary" type="submit">
            Save order
          </button>
          {invoice ? <PrintInvoiceButton invoice={invoice} autoOpen={query.print === "1"} /> : null}
        </div>
      </form>
      {canEditDetails && walkIn ? (
        <div className="admin-form no-print">
          <AdminConfirmDelete
            action="/api/admin/orders"
            fields={{ orderId: order.id, _action: "delete" }}
            buttonLabel="Delete in-store sale"
            title="Delete in-store sale?"
            description="Are you sure you want to delete this in-store sale? Tracked stock will be restored."
            helpText="Delete permanently removes this in-store sale and restores tracked stock."
          />
        </div>
      ) : null}
      <section className="admin-panel-card">
        <h2>Status history</h2>
        {history.length === 0 ? (
          <p>No status changes yet.</p>
        ) : (
          <ul className="admin-recent-list">
            {history.map((entry) => {
              const itemRemoved = entry.note?.startsWith("Removed item:") ?? false;
              return (
                <li key={entry.id}>
                  <strong>
                    {itemRemoved
                      ? "Item removed"
                      : fulfillmentStatusLabels[entry.status as FulfillmentStatus] ?? entry.status}
                  </strong>
                  {entry.note ? <span>{entry.note}</span> : null}
                  <span>{entry.adminName ?? "Customer"}</span>
                  <span>{formatWhen(entry.createdAt)}</span>
                </li>
              );
            })}
          </ul>
        )}
      </section>
      {footers?.salesInvoiceFooter ? <p className="sale-receipt-footer">{footers.salesInvoiceFooter}</p> : null}
    </div>
  );
}
