import { formatTorontoCalendarDay, formatTorontoDateTime, torontoDateOf, torontoToday } from "@/lib/admin/calendar-date";
import { canAssignRepairs, canEditOrderDetails, canUpdateRepair } from "@/lib/admin/permissions";
import { AdminConfirmDelete } from "@/components/admin/admin-confirm-delete";
import { RepairPaymentFields } from "@/components/admin/repair-payment-fields";
import { RepairShareActions } from "@/components/admin/repair-share-actions";
import { buildRepairInvoice } from "@/lib/admin/invoice";
import { RepairDetailFields } from "@/components/admin/repair-detail-fields";
import { RepairUpdateForm } from "@/components/admin/repair-update-form";
import { repairStatusLabels, repairStatuses, type RepairStatus } from "@/lib/repairs/status";
import { centsToInput, formatCents } from "@/lib/server/catalog/text";
import { getCurrentAdmin } from "@/lib/server/admin-auth";
import { redirectToPublicPage } from "@/lib/server/admin/redirect";
import { getAdminRepair, listAssignableRepairStaff } from "@/lib/server/repairs/bookings";
import { defaultTaxRate, invoiceFooters } from "@/lib/server/catalog/settings";
import { TwoDecimalInput } from "@/components/admin/two-decimal-input";
import { RepairCostFields } from "@/components/admin/repair-cost-fields";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Repair · Admin" };

const messages: Record<string, string> = {
  "invalid-status": "That status cannot follow the repair's current status.",
  "invalid-name": "Enter the customer's name.",
  "invalid-phone": "Enter a Canadian phone number, such as 416-555-0199.",
  "invalid-email": "Enter a valid email address, or leave it blank.",
  "estimate-required": "Enter an estimate greater than zero before asking the customer to approve it.",
  "invalid-assignee": "Choose an active admin or staff member.",
  "invalid-cost": "Enter a cost of 0 or more, such as 129.99.",
  "invalid-payment": "Check the payment method and amounts. Split payments must use at least two methods and equal the final cost.",
  "payment-requires-final": "Enter a final cost before recording payment.",
  invalid: "Check the device, brand, service, and issue, then try again.",
  "invalid-date": "Choose a valid order date.",
  "invalid-paid-date": "Choose a valid payment date. It cannot be in the future.",
  unavailable: "The repair could not be saved. Refresh and try again.",
};

function formatWhen(value: string) {
  return formatTorontoDateTime(value);
}

function money(cents: number | null) {
  return cents == null ? "Not set" : formatCents(cents);
}

export default async function AdminRepairDetailPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ error?: string; saved?: string }>;
}) {
  const { id } = await params;
  const query = await searchParams;
  const result = await getAdminRepair(id);
  if (!result) notFound();
  const admin = await getCurrentAdmin();
  if (!admin) redirectToPublicPage("/admin/login");
  const { repair, payments, technicianName, history } = result;
  const paymentLabel =
    repair.paymentMode === "cash"
      ? "Cash"
      : repair.paymentMode === "card"
        ? "Card machine"
        : repair.paymentMode === "etransfer"
          ? "E-Transfer"
          : repair.paymentMode === "split"
            ? "Split payment"
            : "Not set";
  const canManage = canUpdateRepair(admin.role, admin.id, repair.assignedAdminId);
  const canAssign = canAssignRepairs(admin.role);
  const canEditDate = canEditOrderDetails(admin.role);
  const staff = canAssign ? await listAssignableRepairStaff() : [];
  const footers = await invoiceFooters();
  const taxRateBps = await defaultTaxRate();
  // Repairs saved before the tax options existed keep their plain Final cost field.
  const useTaxCalculator = repair.taxMode != null || repair.finalCostCents == null;
  const error = query.error ? messages[query.error] : undefined;
  const invoice = buildRepairInvoice({ repair, payments, footer: footers.repairInvoiceFooter });

  return (
    <div className="admin-catalog sale-receipt">
      <p className="no-print"><Link href="/admin/repairs">Back to repairs</Link></p>
      {query.saved === "1" ? <p className="admin-notice no-print" role="status">Repair saved.</p> : null}
      {error ? <p className="admin-notice admin-notice-error no-print" role="alert">{error}</p> : null}
      <section className="admin-panel-card">
        <h1>{repair.repairNumber}</h1>
        <p>Source: {repair.source === "walk-in" ? "Walk-in" : "Online"}</p>
        <p>{repairStatusLabels[repair.status]} · Submitted {formatWhen(repair.createdAt)}</p>
        {repair.source === "walk-in" ? <div className="no-print"><RepairShareActions repairNumber={repair.repairNumber} phone={repair.customerPhone} /></div> : null}
        <h2>Customer details</h2>
        <dl className="repair-facts">
          <div><dt>Customer</dt><dd>{repair.customerName}</dd></div>
          <div><dt>Email</dt><dd>{repair.customerEmail || "Not provided"}</dd></div>
          <div><dt>Phone</dt><dd>{repair.customerPhone}</dd></div>
        </dl>
        <dl className="repair-facts">
          <div><dt>Device</dt><dd>{repair.deviceType} · {repair.brand} · {repair.model}</dd></div>
          <div><dt>Serial / IMEI</dt><dd>{repair.serialNumber ?? "Not provided"}</dd></div>
          <div><dt>Service</dt><dd>{repair.serviceType}</dd></div>
          <div><dt>Issue</dt><dd>{repair.issueDescription}</dd></div>
          <div><dt>Preferred date (Toronto)</dt><dd>{repair.preferredDate ? formatTorontoCalendarDay(repair.preferredDate) : "Not specified"}</dd></div>
          <div><dt>Shipping address</dt><dd>{repair.shippingAddress ?? "Not provided"}</dd></div>
          <div><dt>Customer note</dt><dd>{repair.customerNote ?? "None"}</dd></div>
          <div><dt>Assigned</dt><dd>{technicianName ?? "Unassigned"}</dd></div>
          <div><dt>Estimated cost</dt><dd>{money(repair.estimatedCostCents)}</dd></div>
          <div><dt>Final cost</dt><dd>{money(repair.finalCostCents)}</dd></div>
          <div><dt>Payment date</dt><dd>{repair.paidDate ? formatTorontoCalendarDay(repair.paidDate) : "Not set"}</dd></div>
          <div><dt>Payment</dt><dd>{paymentLabel}</dd></div>
          {payments.length ? (
            <div>
              <dt>Paid</dt>
              <dd>
                {payments.map((row) => `${row.method === "card" ? "Card" : row.method === "etransfer" ? "E-Transfer" : "Cash"} ${formatCents(row.amountCents)}`).join(" · ")}
              </dd>
            </div>
          ) : null}
          {repair.paymentNote ? <div><dt>Payment note</dt><dd>{repair.paymentNote}</dd></div> : null}
          <div><dt>Internal note</dt><dd>{repair.internalNote ?? "None"}</dd></div>
          {repair.completedAt ? <div><dt>Completed</dt><dd>{formatWhen(repair.completedAt)}</dd></div> : null}
        </dl>
        {repair.photoPath ? <img className="repair-track-photo" src={`/api/repairs/${repair.repairNumber}/photo`} alt="Device photo submitted with the repair" /> : <p>No photo was uploaded.</p>}
      </section>
      {canManage ? (
        <section className="admin-panel-card">
          <h2>Update repair</h2>
          <RepairUpdateForm key={`${repair.status}-${repair.updatedAt}`} invoice={invoice}>
            <input type="hidden" name="repairId" value={repair.id} />
            <label>
              Status
              <select name="status" defaultValue={repair.status}>
                {repairStatuses.map((status) => (
                  <option key={status} value={status}>
                    {repairStatusLabels[status]}{status === repair.status ? " (current)" : ""}
                  </option>
                ))}
              </select>
            </label>
            <p>{canAssign ? "Any status can be saved. The change is recorded in the status history." : "Saving still allows only the next status from the current one."}</p>
            <h3>Customer details</h3>
            {canEditDate ? (
              <label>
                Order date
                <input name="orderDate" type="date" required defaultValue={torontoDateOf(repair.createdAt)} />
              </label>
            ) : null}
            <label>
              Name
              <input name="name" required minLength={2} maxLength={150} defaultValue={repair.customerName} autoComplete="name" />
            </label>
            <label>
              Email
              <input name="email" type="email" maxLength={150} defaultValue={repair.customerEmail} autoComplete="email" placeholder="Optional" />
            </label>
            <label>
              Phone
              <input name="phone" required maxLength={40} defaultValue={repair.customerPhone} inputMode="tel" autoComplete="tel" />
            </label>
            <RepairDetailFields
              deviceType={repair.deviceType}
              brand={repair.brand}
              model={repair.model}
              serialNumber={repair.serialNumber}
              serviceType={repair.serviceType}
              issueDescription={repair.issueDescription}
              customerNote={repair.customerNote}
            />
            {canAssign ? (
              <label>
                Assigned technician
                <select name="assignedAdminId" defaultValue={repair.assignedAdminId ?? ""}>
                  <option value="">Unassigned</option>
                  {staff.map((member) => <option key={member.id} value={member.id}>{member.name}</option>)}
                </select>
              </label>
            ) : <p>Assigned to you. Assignment and costs are managed by an owner or admin.</p>}
            {canAssign ? (
              <>
                <label>
                  Estimated cost (CAD)
                  <TwoDecimalInput name="estimatedCost" defaultMills={repair.estimatedCostCents} placeholder="129.99" />
                </label>
                {useTaxCalculator ? (
                  <RepairCostFields
                    repairCostCents={repair.repairCostCents}
                    taxMode={repair.taxMode}
                    rateBps={repair.taxRateBps ?? taxRateBps}
                    paidDate={repair.paidDate}
                    maxPaidDate={torontoToday()}
                    paymentMode={repair.paymentMode}
                    paymentNote={repair.paymentNote}
                    payments={payments.map((row) => ({ method: row.method, amountCents: row.amountCents }))}
                  />
                ) : (
                  <>
                    <label>
                      Final cost (CAD)
                      <input name="finalCost" inputMode="decimal" defaultValue={centsToInput(repair.finalCostCents)} placeholder="129.99" />
                    </label>
                    <label>
                      Payment date
                      <input name="paidDate" type="date" max={torontoToday()} defaultValue={repair.paidDate ?? torontoToday()} />
                    </label>
                    <RepairPaymentFields
                      finalCostCents={repair.finalCostCents}
                      paymentMode={repair.paymentMode}
                      paymentNote={repair.paymentNote}
                      payments={payments.map((row) => ({ method: row.method, amountCents: row.amountCents }))}
                    />
                  </>
                )}
              </>
            ) : null}
            <label>
              Note for the customer
              <textarea name="customerVisibleNote" maxLength={500} rows={3} placeholder="Shown on the customer's repair page" />
            </label>
            <label>
              Internal note
              <textarea name="internalNote" maxLength={500} rows={3} defaultValue={repair.internalNote ?? ""} />
            </label>
          </RepairUpdateForm>
          {canEditDate ? (
            <div className="admin-form no-print" style={{ marginTop: 16 }}>
              <AdminConfirmDelete
                action="/api/admin/repairs"
                fields={{ repairId: repair.id, _action: "delete" }}
                buttonLabel="Delete repair"
                title="Delete repair?"
                description="Are you sure you want to delete this repair? Status history will be removed."
                helpText="Delete permanently removes this repair and its status history."
              />
            </div>
          ) : null}
        </section>
      ) : (
        <section className="admin-panel-card">
          <p>You can view this repair. Status updates are available after it is assigned to you.</p>
        </section>
      )}
      <section className="admin-panel-card">
        <h2>Status history</h2>
        <ol className="repair-history">
          {history.map((entry) => {
            // Payment entries are written by the system when a payment or Paid date changes.
            const isPayment = !entry.customerVisibleNote && /^(Payment recorded|Payment removed|Payment date |Paid date )/.test(entry.internalNote ?? "");
            return (
              <li key={entry.id}>
                <strong>{isPayment ? "Payment" : repairStatusLabels[entry.status as RepairStatus] ?? entry.status}</strong>
                <span>{formatWhen(entry.createdAt)}{entry.adminName ? ` · ${entry.adminName}` : ""}</span>
                {entry.customerVisibleNote ? <p>Customer: {entry.customerVisibleNote}</p> : null}
                {entry.internalNote ? <p>{isPayment ? entry.internalNote.replace(/^Payment recorded: /, "") : `Internal: ${entry.internalNote}`}</p> : null}
              </li>
            );
          })}
        </ol>
      </section>
    </div>
  );
}
