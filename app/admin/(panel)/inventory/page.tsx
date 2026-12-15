import { hasActiveFilters, isTodayFilter, readDateRange, todayFilterHref } from "@/lib/admin/list-filters";
import { listInventory } from "@/lib/server/catalog/inventory";
import Link from "next/link";

export const dynamic = "force-dynamic";

export default async function AdminInventoryPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; status?: string; from?: string; to?: string }>;
}) {
  const params = await searchParams;
  const range = readDateRange(params.from, params.to);
  const rows = await listInventory(params.q?.trim() ?? "", params.status ?? "", {
    startIso: range.startIso,
    endIso: range.endIso,
  });
  const filtersOn = hasActiveFilters({ q: params.q, status: params.status, from: range.from, to: range.to });

  return (
    <div className="admin-catalog">
      <form className="admin-filters" method="get">
        <label>
          Search
          <input name="q" defaultValue={params.q ?? ""} placeholder="Product or SKU" />
        </label>
        <label>
          Stock status
          <select name="status" defaultValue={params.status ?? ""}>
            <option value="">All</option>
            <option value="in">In Stock</option>
            <option value="low">Low Stock</option>
            <option value="out">Out of Stock</option>
          </select>
        </label>
        {!isTodayFilter(range.from, range.to) ? (
          <a className="admin-quiet" href={todayFilterHref("/admin/inventory", params)}>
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
          Filter
        </button>
        {filtersOn ? (
          <a className="admin-quiet" href="/admin/inventory">
            Clear filters
          </a>
        ) : null}
      </form>
      {rows.length === 0 ? (
        <section className="admin-panel-card">
          <p>No products to show.</p>
        </section>
      ) : (
        <div className="admin-table-wrap">
          <table className="admin-table">
            <thead>
              <tr>
                <th>Product</th>
                <th>SKU</th>
                <th>Stock</th>
                <th>Low-stock threshold</th>
                <th>Status</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => (
                <tr key={row.id}>
                  <td>
                    <span className="admin-product-cell">
                      {row.imageUrl ? <img className="admin-thumb" src={row.imageUrl} alt="" /> : <span className="admin-thumb admin-thumb-empty" aria-hidden="true" />}
                      {row.name}
                    </span>
                  </td>
                  <td>{row.sku}</td>
                  <td>{row.stockQuantity}</td>
                  <td>{row.lowStockThreshold}</td>
                  <td>{row.status}</td>
                  <td>
                    <Link href={`/admin/inventory/${row.id}`}>Adjust</Link>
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
