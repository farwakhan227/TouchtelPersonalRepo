import { AdminNotice } from "@/components/admin/admin-notice";
import { ArchiveButton } from "@/components/admin/archive-button";
import { hasActiveFilters, isTodayFilter, readDateRange, todayFilterHref } from "@/lib/admin/list-filters";
import { listCategories } from "@/lib/server/catalog/categories";
import Link from "next/link";

export const dynamic = "force-dynamic";

export default async function AdminCategoriesPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; from?: string; to?: string; error?: string; saved?: string }>;
}) {
  const params = await searchParams;
  const query = params.q?.trim() ?? "";
  const range = readDateRange(params.from, params.to);
  const rows = await listCategories(query, { startIso: range.startIso, endIso: range.endIso });
  const filtersOn = hasActiveFilters({ q: params.q, from: range.from, to: range.to });

  return (
    <div className="admin-catalog admin-categories">
      <div className="admin-toolbar">
        <form className="admin-filters" method="get">
          <label>
            Search
            <input name="q" defaultValue={query} placeholder="Category name" />
          </label>
          {!isTodayFilter(range.from, range.to) ? (
            <a className="admin-quiet" href={todayFilterHref("/admin/categories", params)}>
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
            <a className="admin-quiet" href="/admin/categories">
              Clear filters
            </a>
          ) : null}
        </form>
        <Link className="admin-primary admin-link-button" href="/admin/categories/new">
          Add category
        </Link>
      </div>
      <AdminNotice error={params.error} saved={params.saved} />
      {rows.length === 0 ? (
        <section className="admin-panel-card">
          <p>{filtersOn ? "No categories match these filters." : "No categories yet."}</p>
        </section>
      ) : (
        <div className="admin-table-wrap">
          <table className="admin-table">
            <thead>
              <tr>
                <th>Image</th>
                <th>Name</th>
                <th>Slug</th>
                <th>Sort</th>
                <th>Status</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => (
                <tr key={row.id}>
                  <td>{row.imageUrl ? <img className="admin-category-thumb" src={row.imageUrl} alt="" /> : <span className="admin-category-thumb admin-category-no-image">No image</span>}</td>
                  <td>{row.name}</td>
                  <td>{row.slug}</td>
                  <td>{row.sortOrder}</td>
                  <td>{row.active ? "Active" : "Inactive"}</td>
                  <td>
                    <div className="admin-actions">
                      <Link className="admin-quiet" href={`/admin/categories/${row.id}`}>Edit</Link>
                      <ArchiveButton action="/api/admin/categories" id={row.id} label={row.name} />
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
