import { CustomerCreatedDialog } from "@/components/admin/customer-created-dialog";
import { formatTorontoDateTime } from "@/lib/admin/calendar-date";
import { walkInPaymentLabels } from "@/lib/orders/status";
import { repairStatusLabels, type RepairStatus } from "@/lib/repairs/status";
import { formatCents } from "@/lib/server/catalog/text";
import { storeCustomerHistory } from "@/lib/server/customers/store";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Customer · Admin" };

const messages: Record<string, string> = {
  balance: "Enter an amount from $0.01 up to the remaining balance.",
  "not-found": "That sale could not be found.",
  origin: "The payment could not be saved from this page. Refresh and try again.",
  unavailable: "The payment could not be saved. Try again.",
};

function when(value: string) {
  return formatTorontoDateTime(value);
}

function methodLabel(method: string) {
  return method === "cash" || method === "card" || method === "etransfer" ? walkInPaymentLabels[method] : method;
}

export default async function AdminCustomerDetailPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ error?: string; saved?: string; created?: string }>;
}) {
  const { id } = await params;
  const query = await searchParams;
  const history = await storeCustomerHistory(id);
  if (!history) notFound();
  const { customer } = history;
  const error = query.error ? messages[query.error] : undefined;

  return (
    <div className="admin-catalog admin-customers admin-customer-detail">
      <CustomerCreatedDialog key={customer.id} open={query.created === "1"} customerId={customer.id} customerName={customer.name} />
      <p><Link href="/admin/customers">Back to customers</Link></p>
      {error ? <p className="admin-notice admin-notice-error" role="alert">{error}</p> : null}
      {query.saved === "payment" ? <p className="admin-notice" role="status">Payment recorded.</p> : null}
      <section className="admin-panel-card">
        <h2>{customer.name}</h2>
        <p>{customer.phone || "No phone"}</p>
        <p>{customer.email || "No email"}</p>
        <dl className="customer-summary">
          <div><dt>Purchases</dt><dd>{formatCents(history.purchases)}</dd></div>
          <div><dt>Paid</dt><dd>{formatCents(history.paid)}</dd></div>
          <div><dt>Pending balance</dt><dd>{formatCents(history.pending)}</dd></div>
          <div><dt>Repairs</dt><dd>{history.repairs}</dd></div>
        </dl>
      </section>
      <section className="admin-panel-card">
        <h2>Sales</h2>
        {history.sales.length === 0 ? <p>No sales yet.</p> : (
          <div className="admin-table-wrap">
            <table className="admin-table">
              <thead>
                <tr><th>Order</th><th>Date</th><th>Product</th><th>Total</th><th>Paid</th><th>Pending</th><th>Status</th></tr>
              </thead>
              <tbody>
                {history.sales.map((sale) => {
                  const pending = sale.fulfillmentStatus === "cancelled" ? 0 : sale.totalCents - sale.paidCents;
                  return (
                    <tr key={sale.id}>
                      <td><Link href={`/admin/orders/${sale.id}`}>{sale.orderNumber}</Link></td>
                      <td>{when(sale.createdAt)}</td>
                      <td>{sale.productNames}</td>
                      <td>{formatCents(sale.totalCents)}</td>
                      <td>{formatCents(sale.paidCents)}</td>
                      <td>{formatCents(pending)}</td>
                      <td>{sale.fulfillmentStatus === "cancelled" ? "Cancelled" : pending === 0 ? "Paid" : sale.paidCents === 0 ? "Unpaid" : "Pending"}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
        {history.sales.filter((sale) => sale.fulfillmentStatus !== "cancelled" && sale.totalCents > sale.paidCents).map((sale) => (
          <form key={`pay-${sale.id}`} className="admin-form" method="post" action="/api/admin/customers/payments">
            <input type="hidden" name="orderId" value={sale.id} />
            <input type="hidden" name="returnTo" value={`/admin/customers/${customer.id}`} />
            <p>Record a payment for {sale.orderNumber}. Remaining {formatCents(sale.totalCents - sale.paidCents)}.</p>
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
        ))}
      </section>
      <section className="admin-panel-card">
        <h2>Payments</h2>
        {history.payments.length === 0 ? <p>No payments yet.</p> : (
          <ul className="admin-recent-list">
            {history.payments.map((payment) => (
              <li key={payment.id}>
                <Link href={`/admin/orders/${payment.orderId}`}>{payment.orderNumber}</Link>
                {" · "}{methodLabel(payment.method)}{" · "}{formatCents(payment.amountCents)}{payment.note ? ` · ${payment.note}` : ""}{" · "}{when(payment.createdAt)}
              </li>
            ))}
          </ul>
        )}
      </section>
      <section className="admin-panel-card">
        <h2>Repairs</h2>
        {history.repairRows.length === 0 ? <p>No repairs yet.</p> : (
          <ul className="admin-recent-list">
            {history.repairRows.map((repair) => (
              <li key={repair.id}>
                <Link href={`/admin/repairs/${repair.id}`}>{repair.repairNumber}</Link>
                {" · "}{repair.deviceType} {repair.model}{" · "}{repairStatusLabels[repair.status as RepairStatus] ?? repair.status}{" · "}{when(repair.createdAt)}
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
