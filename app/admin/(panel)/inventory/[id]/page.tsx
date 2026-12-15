import { AdminNotice } from "@/components/admin/admin-notice";
import { formatTorontoDateTime } from "@/lib/admin/calendar-date";
import { adjustmentReasonLabels, adjustmentReasons, getInventoryProduct } from "@/lib/server/catalog/inventory";
import { notFound } from "next/navigation";

export const dynamic = "force-dynamic";

export default async function InventoryProductPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ error?: string; saved?: string }>;
}) {
  const { id } = await params;
  const query = await searchParams;
  const record = await getInventoryProduct(id);
  if (!record) notFound();
  const { product, history } = record;

  return (
    <div className="admin-catalog">
      <AdminNotice error={query.error} saved={query.saved} />
      <section className="admin-panel-card">
        <div className="admin-product-cell">
          {product.imageUrl ? <img className="admin-thumb" src={product.imageUrl} alt="" /> : <span className="admin-thumb admin-thumb-empty" aria-hidden="true" />}
          <h2>{product.name}</h2>
        </div>
        <dl className="admin-stock-summary">
          <div>
            <dt>SKU</dt>
            <dd>{product.sku}</dd>
          </div>
          <div>
            <dt>Current stock</dt>
            <dd>{product.stockQuantity}</dd>
          </div>
          <div>
            <dt>Low-stock threshold</dt>
            <dd>{product.lowStockThreshold}</dd>
          </div>
          <div>
            <dt>Status</dt>
            <dd>{product.status}</dd>
          </div>
        </dl>
      </section>
      <form className="admin-form" action="/api/admin/inventory" method="post">
        <input type="hidden" name="productId" value={product.id} />
        <label>
          Change amount
          <input name="changeAmount" required inputMode="numeric" placeholder="Use a negative number to remove stock" />
        </label>
        <label>
          Reason
          <select name="reason" defaultValue="received">
            {adjustmentReasons.map((reason) => (
              <option key={reason} value={reason}>
                {adjustmentReasonLabels[reason]}
              </option>
            ))}
          </select>
        </label>
        <label>
          Note
          <textarea name="note" rows={3} maxLength={500} />
        </label>
        <div className="admin-form-actions">
          <button className="admin-primary" type="submit">
            Save adjustment
          </button>
          <a href="/admin/inventory">Back to inventory</a>
        </div>
      </form>
      <section className="admin-panel-card">
        <h2>Adjustment history</h2>
        {history.length === 0 ? (
          <p>No adjustments yet.</p>
        ) : (
          <div className="admin-table-wrap">
            <table className="admin-table">
              <thead>
                <tr>
                  <th>When</th>
                  <th>Admin</th>
                  <th>Change</th>
                  <th>Previous stock</th>
                  <th>Quantity after</th>
                  <th>Reason</th>
                  <th>Note</th>
                </tr>
              </thead>
              <tbody>
                {history.map((entry) => (
                  <tr key={entry.id}>
                    <td>{formatTorontoDateTime(entry.createdAt)}</td>
                    <td>{entry.adminName ?? "—"}</td>
                    <td>{entry.changeAmount > 0 ? `+${entry.changeAmount}` : entry.changeAmount}</td>
                    <td>{entry.quantityAfter - entry.changeAmount}</td>
                    <td>{entry.quantityAfter}</td>
                    <td>{adjustmentReasonLabels[entry.reason as keyof typeof adjustmentReasonLabels] ?? entry.reason}</td>
                    <td>{entry.note ?? "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
