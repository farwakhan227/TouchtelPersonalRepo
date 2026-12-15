import { AdminNotice } from "@/components/admin/admin-notice";
import { ArchiveButton } from "@/components/admin/archive-button";
import { hasActiveFilters, isTodayFilter, readDateRange, todayFilterHref } from "@/lib/admin/list-filters";
import { listBrands } from "@/lib/server/catalog/brands";
import Link from "next/link";

export const dynamic = "force-dynamic";

export default async function AdminBrandsPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; from?: string; to?: string; error?: string; saved?: string }>;
}) {
  const params = await searchParams;
  const query = params.q?.trim() ?? "";
  const range = readDateRange(params.from, params.to);
  const rows = await listBrands(query, { startIso: range.startIso, endIso: range.endIso });
  const filtersOn = hasActiveFilters({ q: params.q, from: range.from, to: range.to });

  return (
    <div className="admin-catalog admin-brands">
      <div className="admin-toolbar">
        <form className="admin-filters" method="get">
          <label>
            Search
            <input name="q" defaultValue={query} placeholder="Brand name" />
          </label>
          {!isTodayFilter(range.from, range.to) ? (
            <a className="admin-quiet" href={todayFilterHref("/admin/brands", params)}>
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
          <button className="admin-primary" type="submit">
            Search
          </button>
          {filtersOn ? (
            <a className="admin-quiet" href="/admin/brands">
              Clear filters
            </a>
          ) : null}
        </form>
        <Link className="admin-primary admin-link-button" href="/admin/brands/new">
          Add brand
        </Link>
      </div>
      <AdminNotice error={params.error} saved={params.saved} />
      {rows.length === 0 ? (
        <section className="admin-panel-card">
          <p>{filtersOn ? "No brands match these filters." : "No brands yet."}</p>
        </section>
      ) : (
        <div className="admin-table-wrap">
          <table className="admin-table">
            <thead>
              <tr>
                <th>Name</th>
                <th>Slug</th>
                <th>Status</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => (
                <tr key={row.id}>
                  <td>{row.name}</td>
                  <td>{row.slug}</td>
                  <td>{row.active ? "Active" : "Inactive"}</td>
                  <td>
                    <div className="admin-actions">
                      <Link className="admin-quiet" href={`/admin/brands/${row.id}`}>Edit</Link>
                      <ArchiveButton action="/api/admin/brands" id={row.id} label={row.name} />
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
