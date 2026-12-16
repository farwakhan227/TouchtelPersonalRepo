import { hasActiveFilters, isTodayFilter, readDateRange, todayFilterHref } from "@/lib/admin/list-filters";
import { AutoSubmitSelect } from "@/components/admin/auto-submit-select";
import { ClickableRow } from "@/components/admin/clickable-row";
import { formatCents } from "@/lib/server/catalog/text";
import { listStoreCustomers } from "@/lib/server/customers/store";
import type { Metadata } from "next";
import Link from "next/link";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Customers · Admin" };

export default async function AdminCustomersPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; from?: string; to?: string; payment?: string }>;
}) {
  const params = await searchParams;
  const query = params.q?.trim() ?? "";
  const payment = params.payment === "paid" || params.payment === "unpaid" ? params.payment : "";
  const range = readDateRange(params.from, params.to);
  let rows: Awaited<ReturnType<typeof listStoreCustomers>> = [];
  let unavailable = false;
  try {
    rows = await listStoreCustomers(query, { startIso: range.startIso, endIso: range.endIso }, payment);
  } catch (error) {
    unavailable = true;
    console.error("Customer list failed", error instanceof Error ? error.message : "unknown");
  }
  const filtersOn = hasActiveFilters({ q: params.q, from: range.from, to: range.to, payment });

  return (
    <div className="admin-catalog admin-customers">
      <form className="admin-filters admin-panel-card" method="get">
        <label>
          Search
          <input name="q" defaultValue={query} placeholder="Name, phone, or email" />
        </label>
        {!isTodayFilter(range.from, range.to) ? (
          <a className="admin-quiet" href={todayFilterHref("/admin/customers", params)}>Today</a>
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
          Payment
          <AutoSubmitSelect name="payment" defaultValue={payment}>
            <option value="">All</option>
            <option value="paid">Paid (nothing owed)</option>
            <option value="unpaid">Unpaid (balance owed)</option>
          </AutoSubmitSelect>
        </label>
        <button className="admin-primary" type="submit">Search</button>
        <Link className="admin-primary" href="/admin/customers/new">Add new customer</Link>
        {filtersOn ? <a className="admin-quiet" href="/admin/customers">Clear filters</a> : null}
      </form>
      {unavailable ? (
        <section className="admin-panel-card">
          <p>Customers could not be loaded. Refresh and try again.</p>
        </section>
      ) : rows.length === 0 ? (
        <section className="admin-panel-card">
          <p>{filtersOn ? "No customers match these filters." : "No customers yet. A new customer is saved from an in-store sale or repair."}</p>
        </section>
      ) : (
        <div className="admin-table-wrap">
          <table className="admin-table">
            <caption>Customer directory</caption>
            <thead>
              <tr>
                <th>Name</th>
                <th>Phone</th>
                <th>Email</th>
                <th>Purchases</th>
                <th>Paid</th>
                <th>Pending</th>
                <th>Repairs</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => (
                <ClickableRow key={row.id} href={`/admin/customers/${row.id}`}>
                  <td>{row.name}</td>
                  <td>{row.phone || "—"}</td>
                  <td>{row.email || "—"}</td>
                  <td>{formatCents(row.purchases)}</td>
                  <td>{formatCents(row.paid)}</td>
                  <td>{formatCents(row.pending)}</td>
                  <td>{row.repairs}</td>
                  <td>
                    <Link href={`/admin/customers/${row.id}`}>View</Link>
                  </td>
                </ClickableRow>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
