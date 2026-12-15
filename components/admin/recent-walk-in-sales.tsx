import { formatTorontoDateTime } from "@/lib/admin/calendar-date";
import { hasActiveFilters, isTodayFilter, readDateRange, todayFilterHref } from "@/lib/admin/list-filters";
import { formatCents } from "@/lib/server/catalog/text";
import { listOrders } from "@/lib/server/orders/admin";
import Link from "next/link";

/** Temporary page size for testing; raise to 20 later. */
const PAGE_SIZE = 20;

function pageHref(page: number, params: { q?: string; product?: string; from?: string; to?: string }) {
  const query = new URLSearchParams();
  if (params.q?.trim()) query.set("q", params.q.trim());
  if (params.product?.trim()) query.set("product", params.product.trim());
  if (params.from) query.set("from", params.from);
  if (params.to) query.set("to", params.to);
  if (page > 1) query.set("page", String(page));
  const qs = query.toString();
  return qs ? `/admin/sales?${qs}` : "/admin/sales";
}

export async function RecentWalkInSales({
  q,
  product,
  from,
  to,
  page: pageParam,
}: {
  q?: string;
  product?: string;
  from?: string;
  to?: string;
  page?: string;
}) {
  const range = readDateRange(from, to);
  const rows = await listOrders({
    query: q?.trim() ?? "",
    product: product?.trim() ?? "",
    source: "walk-in",
    startIso: range.startIso,
    endIso: range.endIso,
  });
  const filtersOn = hasActiveFilters({ q, product, from: range.from, to: range.to });
  const totalPages = Math.max(1, Math.ceil(rows.length / PAGE_SIZE));
  const requested = Number.parseInt(pageParam ?? "1", 10);
  const page = Number.isFinite(requested) && requested > 0 ? Math.min(requested, totalPages) : 1;
  const start = (page - 1) * PAGE_SIZE;
  const pageRows = rows.slice(start, start + PAGE_SIZE);
  const filterParams = { q, product, from: range.from || undefined, to: range.to || undefined };
  const fromRow = rows.length === 0 ? 0 : start + 1;
  const toRow = start + pageRows.length;

  return (
    <section className="admin-panel-card in-store-recent-sales">
      <h2>Recent in-store sales</h2>
      <form className="admin-filters" method="get">
        <label>
          Search
          <input name="q" defaultValue={q ?? ""} placeholder="Order #, customer, email, or phone" />
        </label>
        <label>
          Product name
          <input name="product" defaultValue={product ?? ""} placeholder="Product name or SKU" />
        </label>
        {!isTodayFilter(range.from, range.to) ? (
          <a className="admin-quiet" href={todayFilterHref("/admin/sales", { q, product })}>Today</a>
        ) : null}
        <label>
          From
          <input name="from" type="date" defaultValue={range.from} />
        </label>
        <label>
          To
          <input name="to" type="date" defaultValue={range.to} />
        </label>
        <button className="admin-primary" type="submit">Filter</button>
        {filtersOn ? <a className="admin-quiet" href="/admin/sales">Clear filters</a> : null}
      </form>
      {range.error ? <p className="admin-notice admin-notice-error" role="alert">{range.error}</p> : null}
      {rows.length === 0 ? (
        <p>No in-store sales match these filters.</p>
      ) : (
        <>
          <div className="admin-table-wrap">
            <table className="admin-table admin-stack-table">
              <thead>
                <tr>
                  <th>Order</th>
                  <th>Date</th>
                  <th>Customer</th>
                  <th>Product</th>
                  <th>Total</th>
                  <th></th>
                </tr>
              </thead>
              <tbody>
                {pageRows.map((row) => (
                  <tr key={row.id}>
                    <td data-label="Order"><Link href={`/admin/orders/${row.id}`}>{row.orderNumber}</Link></td>
                    <td data-label="Date">{formatTorontoDateTime(row.createdAt)}</td>
                    <td data-label="Customer">{row.customerName}</td>
                    <td data-label="Product">{row.productNames}</td>
                    <td data-label="Total">{formatCents(row.totalCents)}</td>
                    <td className="admin-stack-action"><Link href={`/admin/orders/${row.id}?print=1`}>Print</Link></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <nav className="admin-pagination" aria-label="Recent sales pages">
            <p className="admin-pagination-summary">
              Showing {fromRow}–{toRow} of {rows.length}
            </p>
            <div className="admin-pagination-controls">
              {page > 1 ? (
                <Link className="admin-quiet" href={pageHref(page - 1, filterParams)}>Previous</Link>
              ) : (
                <span className="admin-quiet is-disabled">Previous</span>
              )}
              {Array.from({ length: totalPages }, (_, index) => {
                const number = index + 1;
                return number === page ? (
                  <span key={number} className="admin-pagination-page is-current" aria-current="page">{number}</span>
                ) : (
                  <Link key={number} className="admin-pagination-page" href={pageHref(number, filterParams)}>{number}</Link>
                );
              })}
              {page < totalPages ? (
                <Link className="admin-quiet" href={pageHref(page + 1, filterParams)}>Next</Link>
              ) : (
                <span className="admin-quiet is-disabled">Next</span>
              )}
            </div>
          </nav>
        </>
      )}
    </section>
  );
}
