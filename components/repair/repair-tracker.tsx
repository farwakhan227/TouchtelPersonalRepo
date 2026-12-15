import { RepairReturnOption } from "@/components/repair/repair-return-option";
import { formatTorontoCalendarDay, formatTorontoDateTime } from "@/lib/admin/calendar-date";
import { formatCents } from "@/lib/server/catalog/text";
import { repairDecisionErrors } from "@/lib/repairs/messages";
import { customerRepairStatusLabels, customerRepairStepIndex, customerRepairSteps } from "@/lib/repairs/status";
import type { CustomerRepair } from "@/lib/server/repairs/bookings";

function formatWhen(value: string) {
  return formatTorontoDateTime(value);
}

function money(cents: number | null) {
  return cents == null ? "Not set" : formatCents(cents);
}

export function RepairTracker({
  repair,
  submitted = false,
  saved = false,
  returnSaved = false,
  error = "",
  returnError = "",
  returnPath,
}: {
  repair: CustomerRepair;
  submitted?: boolean;
  saved?: boolean;
  returnSaved?: boolean;
  error?: string;
  returnError?: string;
  returnPath: string;
}) {
  const step = customerRepairStepIndex(repair.status);
  const cancelled = repair.status === "cancelled";
  const errorMessage = error ? repairDecisionErrors[error] ?? "The repair could not be updated. Please try again." : "";

  return (
    <article className="repair-track">
      {submitted ? (
        <p className="repair-track-banner" role="status">
          Repair request submitted successfully. Keep this repair number: <strong>{repair.repairNumber}</strong>
        </p>
      ) : null}
      {saved ? <p className="repair-track-banner" role="status">Your decision was saved.</p> : null}
      {errorMessage ? <p className="repair-track-error" role="alert">{errorMessage}</p> : null}
      <p className="commerce-eyebrow">REPAIR</p>
      <h1>{repair.repairNumber}</h1>
      <p>Submitted {formatWhen(repair.createdAt)}</p>
      <p className="repair-track-status">{customerRepairStatusLabels[repair.status]}</p>
      {cancelled ? <p>This repair request was cancelled.</p> : (
        <ol className="repair-steps" aria-label="Repair progress">
          {customerRepairSteps.map((status, index) => (
            <li key={status} className={index < step ? "is-done" : index === step ? "is-current" : undefined}>
              {customerRepairStatusLabels[status]}
            </li>
          ))}
        </ol>
      )}
      <dl className="repair-facts">
        <div><dt>Device</dt><dd>{repair.deviceType} · {repair.brand} · {repair.model}</dd></div>
        {repair.serialNumber ? <div><dt>Serial / IMEI</dt><dd>{repair.serialNumber}</dd></div> : null}
        <div><dt>Service</dt><dd>{repair.serviceType}</dd></div>
        <div><dt>Issue</dt><dd>{repair.issueDescription}</dd></div>
        <div><dt>Preferred date (Toronto)</dt><dd>{repair.preferredDate ? formatTorontoCalendarDay(repair.preferredDate) : "Not specified"}</dd></div>
        {repair.technicianName ? <div><dt>Technician</dt><dd>{repair.technicianName}</dd></div> : null}
        <div><dt>Estimated repair cost</dt><dd>{money(repair.estimatedCostCents)}</dd></div>
        <div><dt>Final repair cost</dt><dd>{money(repair.finalCostCents)}</dd></div>
        {repair.customerNote ? <div><dt>Your note</dt><dd>{repair.customerNote}</dd></div> : null}
        {repair.completedAt ? <div><dt>Completed</dt><dd>{formatWhen(repair.completedAt)}</dd></div> : null}
      </dl>
      <RepairReturnOption repairNumber={repair.repairNumber} shippingAddress={repair.shippingAddress} returnPath={returnPath} saved={returnSaved} error={returnError} />
      {repair.hasPhoto ? <img className="repair-track-photo" src={`/api/repairs/${repair.repairNumber}/photo`} alt="Photo of the device" /> : null}
      {repair.status === "awaiting-approval" ? (
        <form className="repair-decision" action="/api/repairs/decision" method="post">
          <p>Estimated repair cost: {money(repair.estimatedCostCents)}</p>
          <p>Status: Awaiting your approval</p>
          <input type="hidden" name="repairNumber" value={repair.repairNumber} />
          <button className="button" name="decision" value="approve" type="submit">Approve Repair</button>
          <button className="button outline" name="decision" value="decline" type="submit">Decline Repair</button>
        </form>
      ) : null}
      <h2>Updates</h2>
      <ol className="repair-history">
        {repair.history.map((entry) => (
          <li key={`${entry.createdAt}-${entry.status}`}>
            <strong>{customerRepairStatusLabels[entry.status]}</strong>
            <span>{formatWhen(entry.createdAt)}</span>
            {entry.note ? <p>{entry.note}</p> : null}
          </li>
        ))}
      </ol>
    </article>
  );
}
