import { formatTorontoDateTime } from "@/lib/admin/calendar-date";
import { hasActiveFilters, isTodayFilter, readDateRange, todayFilterHref } from "@/lib/admin/list-filters";
import { deviceTypes } from "@/lib/repair/catalog";
import { repairStatusLabels, repairStatuses, type RepairStatus } from "@/lib/repairs/status";
import { formatCents } from "@/lib/server/catalog/text";
import { listAdminRepairs, listAssignableRepairStaff } from "@/lib/server/repairs/bookings";
import type { Metadata } from "next";
import Link from "next/link";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Repairs · Admin" };

const messages: Record<string, string> = {
  "not-found": "That repair could not be found.",
  unavailable: "The repair could not be saved. Try again.",
};

export default async function AdminRepairsPage({
  searchParams,
}: {
  searchParams: Promise<{
    q?: string;
    status?: string;
    assignee?: string;
    device?: string;
    source?: string;
    from?: string;
    to?: string;
    error?: string;
    saved?: string;
  }>;
}) {
  const params = await searchParams;
  const range = readDateRange(params.from, params.to);
  const [rows, staff] = await Promise.all([
    listAdminRepairs(params.q?.trim() ?? "", params.status ?? "", params.assignee ?? "", params.device ?? "", {
      startIso: range.startIso,
      endIso: range.endIso,
      source: params.source ?? "",
    }),
    listAssignableRepairStaff(),
  ]);
  const error = params.error ? messages[params.error] : range.error ?? undefined;
  const filtersOn = hasActiveFilters({
    q: params.q,
    status: params.status,
    assignee: params.assignee,
    device: params.device,
    source: params.source,
    from: range.from,
    to: range.to,
  });

  return (
    <div className="admin-catalog">
      <p className="admin-form-actions"><Link className="admin-primary" href="/admin/repairs/new">Create repair</Link></p>
      {params.saved === "1" ? <p className="admin-notice" role="status">Repair saved.</p> : null}
      {params.saved === "deleted" ? <p className="admin-notice" role="status">Repair deleted.</p> : null}
      {error ? <p className="admin-notice admin-notice-error" role="alert">{error}</p> : null}
      <form className="admin-filters" method="get">
        <label>
          Search
          <input name="q" defaultValue={params.q ?? ""} placeholder="Repair #, customer, phone, model, brand, IMEI, issue, notes, service, or assignee" />
        </label>
        {!isTodayFilter(range.from, range.to) ? (
          <a className="admin-quiet" href={todayFilterHref("/admin/repairs", params)}>Today</a>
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
          Status
          <select name="status" defaultValue={params.status ?? ""}>
            <option value="">All</option>
            {repairStatuses.map((status) => <option key={status} value={status}>{repairStatusLabels[status]}</option>)}
          </select>
        </label>
        <label>
          Source
          <select name="source" defaultValue={params.source ?? ""}>
            <option value="">All</option>
            <option value="walk-in">Walk-in</option>
            <option value="online">Online</option>
          </select>
        </label>
        <label>
          Assigned
          <select name="assignee" defaultValue={params.assignee ?? ""}>
            <option value="">Anyone</option>
            <option value="unassigned">Unassigned</option>
            {staff.map((member) => <option key={member.id} value={member.id}>{member.name}</option>)}
          </select>
        </label>
        <label>
          Device
          <select name="device" defaultValue={params.device ?? ""}>
            <option value="">All</option>
            {deviceTypes.map((device) => <option key={device} value={device}>{device}</option>)}
          </select>
        </label>
        <button className="admin-primary" type="submit">Filter</button>
        {filtersOn ? <a className="admin-quiet" href="/admin/repairs">Clear filters</a> : null}
      </form>
      {rows.length === 0 ? (
        <section className="admin-panel-card"><p>No repairs to show.</p></section>
      ) : (
        <div className="admin-table-wrap">
          <table className="admin-table">
            <thead>
              <tr>
                <th>Repair</th>
                <th>Source</th>
                <th>Date</th>
                <th>Customer</th>
                <th>Device</th>
                <th>Brand</th>
                <th>Product</th>
                <th>Service</th>
                <th>Status</th>
                <th>Assigned</th>
                <th>Estimate</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => (
                <tr key={row.id}>
                  <td><Link href={`/admin/repairs/${row.id}`}>{row.repairNumber}</Link></td>
                  <td>{row.source === "walk-in" ? "Walk-in" : "Online"}</td>
                  <td>{formatTorontoDateTime(row.createdAt)}</td>
                  <td>{row.customerName}{row.customerEmail ? <><br /><small>{row.customerEmail}</small></> : null}</td>
                  <td>{row.deviceType}</td>
                  <td>{row.brand}</td>
                  <td>{row.model?.trim() || "—"}</td>
                  <td>{row.serviceType}</td>
                  <td>{repairStatusLabels[row.status as RepairStatus] ?? row.status}</td>
                  <td>{row.assignedName ?? "Unassigned"}</td>
                  <td>{row.estimatedCostCents == null ? "—" : formatCents(row.estimatedCostCents)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
