import { AdminNotice } from "@/components/admin/admin-notice";
import { ProductSelection, ProductSelectCheckbox } from "@/components/admin/product-selection";
import { hasActiveFilters, isTodayFilter, readDateRange, todayFilterHref } from "@/lib/admin/list-filters";
import { listBrandOptions } from "@/lib/server/catalog/brands";
import { listCategoryOptions } from "@/lib/server/catalog/categories";
import { formatCents, listProducts, stockStatus } from "@/lib/server/catalog/products";
import Link from "next/link";

export const dynamic = "force-dynamic";

export default async function AdminProductsPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; categoryId?: string; brandId?: string; published?: string; status?: string; from?: string; to?: string; error?: string; saved?: string }>;
}) {
  const params = await searchParams;
  const range = readDateRange(params.from, params.to);
  const [rows, categories, brands] = await Promise.all([
    listProducts({
      q: params.q,
      categoryId: params.categoryId,
      brandId: params.brandId,
      published: params.published,
      status: params.status,
      startIso: range.startIso,
      endIso: range.endIso,
    }),
    listCategoryOptions(),
    listBrandOptions(),
  ]);
  const filtersOn = hasActiveFilters({
    q: params.q,
    categoryId: params.categoryId,
    brandId: params.brandId,
    published: params.published,
    status: params.status,
    from: range.from,
    to: range.to,
  });

  return (
    <div className="admin-catalog">
      <div className="admin-toolbar">
        <form className="admin-filters" method="get">
          <label>
            Search
            <input name="q" defaultValue={params.q ?? ""} placeholder="Name, SKU, or slug" />
          </label>
          <label>
            Category
            <select name="categoryId" defaultValue={params.categoryId ?? ""}>
              <option value="">All categories</option>
              {categories.map((category) => (
                <option key={category.id} value={category.id}>
                  {category.name}
                </option>
              ))}
            </select>
          </label>
          <label>
            Brand
            <select name="brandId" defaultValue={params.brandId ?? ""}>
              <option value="">All brands</option>
              {brands.map((brand) => (
                <option key={brand.id} value={brand.id}>
                  {brand.name}
                </option>
              ))}
            </select>
          </label>
          <label>
            Published
            <select name="published" defaultValue={params.published ?? ""}>
              <option value="">All</option>
              <option value="published">Published</option>
              <option value="unpublished">Unpublished</option>
            </select>
          </label>
          <label>
            Stock status
            <select name="status" defaultValue={params.status ?? ""}>
              <option value="">All stock</option>
              <option value="in">In Stock</option>
              <option value="low">Low Stock</option>
              <option value="out">Out of Stock</option>
            </select>
          </label>
          {!isTodayFilter(range.from, range.to) ? (
            <a className="admin-quiet" href={todayFilterHref("/admin/products", params)}>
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
            <a className="admin-quiet" href="/admin/products">
              Clear filters
            </a>
          ) : null}
        </form>
        <Link className="admin-primary admin-link-button" href="/admin/products/import">
          Import Products
        </Link>
        <Link className="admin-primary admin-link-button" href="/admin/products/new">
          Add product
        </Link>
      </div>
      <AdminNotice error={params.error} saved={params.saved} />
      <ProductSelection products={rows} categories={categories.map(({id, name}) => ({id, name}))} brands={brands.map(({id, name}) => ({id, name}))}>
      {rows.length === 0 ? (
        <section className="admin-panel-card">
          <p>No products yet.</p>
        </section>
      ) : (
        <div className="admin-table-wrap">
          <table className="admin-table">
            <thead>
              <tr>
                <th><ProductSelectCheckbox label="Select all visible products" /></th>
                <th>Product</th>
                <th>SKU</th>
                <th>Category</th>
                <th>Brand</th>
                <th>Price</th>
                <th>Stock</th>
                <th>Status</th>
                <th>Featured</th>
                <th>Published</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => (
                <tr key={row.id}>
                  <td><ProductSelectCheckbox id={row.id} label={`Select ${row.name} (${row.sku})`} /></td>
                  <td>
                    <span className="admin-product-cell">
                      {row.primaryImageUrl ? (
                        <img className="admin-thumb" src={row.primaryImageUrl} alt="" />
                      ) : (
                        <span className="admin-thumb admin-thumb-empty" aria-hidden="true" />
                      )}
                      <Link href={`/admin/products/${row.id}`}>{row.name}</Link>
                    </span>
                  </td>
                  <td>{row.sku}</td>
                  <td>{row.categoryName ?? "—"}</td>
                  <td>{row.brandName ?? "—"}</td>
                  <td>{formatCents(row.priceCents)}</td>
                  <td>{row.stockQuantity}</td>
                  <td>{stockStatus(row.stockQuantity, row.lowStockThreshold)}</td>
                  <td>{row.featured ? "Yes" : "No"}</td>
                  <td>{row.published ? "Published" : "Unpublished"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      </ProductSelection>
    </div>
  );
}
