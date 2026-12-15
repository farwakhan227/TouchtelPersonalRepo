import { fulfillmentStatusLabels, paymentMethodLabels, paymentStatusLabels, fulfillmentStatuses, paymentStatuses, walkInPaymentSummary, type FulfillmentStatus, type PaymentMethod, type PaymentStatus } from "@/lib/orders/status";
import { formatTorontoDateTime } from "@/lib/admin/calendar-date";
import { hasActiveFilters, isTodayFilter, readDateRange, todayFilterHref } from "@/lib/admin/list-filters";
import { formatCents } from "@/lib/server/catalog/text";
import { listOrders } from "@/lib/server/orders/admin";
import type { Metadata } from "next";
import Link from "next/link";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Orders · Admin" };

const orderMessages: Record<string, string> = {
  "not-found": "That order could not be found.",
  "invalid-status": "Choose a valid order status and payment status.",
  unavailable: "The order could not be saved. Try again.",
};

export default async function AdminOrdersPage({
  searchParams,
}: {
  searchParams: Promise<{
    q?: string;
    fulfillment?: string;
    payment?: string;
    product?: string;
    source?: string;
    from?: string;
    to?: string;
    error?: string;
    saved?: string;
  }>;
}) {
  const params = await searchParams;
  const range = readDateRange(params.from, params.to);
  const rows = await listOrders({
    query: params.q?.trim() ?? "",
    fulfillment: params.fulfillment ?? "",
    payment: params.payment ?? "",
    product: params.product?.trim() ?? "",
    source: params.source ?? "",
    startIso: range.startIso,
    endIso: range.endIso,
  });
  const error = params.error ? orderMessages[params.error] : range.error ?? undefined;
  const filtersOn = hasActiveFilters({
    q: params.q,
    fulfillment: params.fulfillment,
    payment: params.payment,
    product: params.product,
    source: params.source,
    from: range.from,
    to: range.to,
  });

  return (
    <div className="admin-catalog">
      {params.saved === "deleted" ? <p className="admin-notice" role="status">In-store sale deleted.</p> : null}
      {error ? (
        <p className="admin-notice admin-notice-error" role="alert">
          {error}
        </p>
      ) : null}
      <form className="admin-filters" method="get">
        <label>
          Search
          <input name="q" defaultValue={params.q ?? ""} placeholder="Order #, customer, email, phone, or product" />
        </label>
        <label>
          Product name
          <input name="product" defaultValue={params.product ?? ""} placeholder="Product name or SKU" />
        </label>
        {!isTodayFilter(range.from, range.to) ? (
          <a className="admin-quiet" href={todayFilterHref("/admin/orders", params)}>
            Today
          </a>
        ) : null}
        <label>
          From
          <input name="from" type="date" defaultValue={range.from} />
        </label>
        <label>
          To
          <input name="to" type="date" defaultValue={range.to} />
        </label>
        <label>
          Source
          <select name="source" defaultValue={params.source ?? ""}>
            <option value="">All</option>
            <option value="walk-in">In-store</option>
            <option value="online">Online</option>
          </select>
        </label>
        <label>
          Fulfillment
          <select name="fulfillment" defaultValue={params.fulfillment ?? ""}>
            <option value="">All</option>
            {fulfillmentStatuses.map((status) => (
              <option key={status} value={status}>
                {fulfillmentStatusLabels[status]}
              </option>
            ))}
          </select>
        </label>
        <label>
          Payment
          <select name="payment" defaultValue={params.payment ?? ""}>
            <option value="">All</option>
            {paymentStatuses.map((status) => (
              <option key={status} value={status}>
                {paymentStatusLabels[status]}
              </option>
            ))}
          </select>
        </label>
        <button className="admin-primary" type="submit">
          Filter
        </button>
        {filtersOn ? (
          <a className="admin-quiet" href="/admin/orders">
            Clear filters
          </a>
        ) : null}
      </form>
      {rows.length === 0 ? (
        <section className="admin-panel-card">
          <p>No orders to show.</p>
        </section>
      ) : (
        <div className="admin-table-wrap">
          <table className="admin-table">
            <thead>
              <tr>
                <th>Order</th>
                <th>Source</th>
                <th>Date</th>
                <th>Customer</th>
                <th>Product</th>
                <th>Total</th>
                <th>Fulfillment</th>
                <th>Payment</th>
                <th>Method</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => (
                <tr key={row.id}>
                  <td>
                    <Link href={`/admin/orders/${row.id}`}>{row.orderNumber}</Link>
                  </td>
                  <td>{row.source === "walk-in" ? "Walk-in" : "Online"}</td>
                  <td>{formatTorontoDateTime(row.createdAt)}</td>
                  <td>
                    {row.customerName}
                    {row.customerEmail ? (
                      <>
                        <br />
                        <small>{row.customerEmail}</small>
                      </>
                    ) : null}
                  </td>
                  <td>{row.productNames}</td>
                  <td>{formatCents(row.totalCents)}</td>
                  <td>{fulfillmentStatusLabels[row.fulfillmentStatus as FulfillmentStatus] ?? row.fulfillmentStatus}</td>
                  <td>{paymentStatusLabels[row.paymentStatus as PaymentStatus] ?? row.paymentStatus}</td>
                  <td>{row.source === "walk-in" ? walkInPaymentSummary(row.paymentMethods) || "Walk-in" : paymentMethodLabels[row.paymentMethod as PaymentMethod] ?? row.paymentMethod}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
