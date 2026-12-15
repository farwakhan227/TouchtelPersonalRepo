import { formatTorontoCalendarDay } from "@/lib/admin/calendar-date";
import { hasActiveFilters, isTodayFilter, readDateRange, todayDateString, todayFilterHref } from "@/lib/admin/list-filters";
import { canEditOrderDetails } from "@/lib/admin/permissions";
import { ExpenseDeleteButton } from "@/components/admin/expense-delete-button";
import { requireAdminCapability } from "@/lib/server/admin/access";
import { getCashBalance, listExpenses } from "@/lib/server/admin/expenses";
import { centsToInput, formatCents } from "@/lib/server/catalog/text";
import type { Metadata } from "next";
import Link from "next/link";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Expenses · Admin" };

const messages: Record<string, string> = {
  "invalid-cash": "Enter a cash amount of $0.00 or more.",
  "invalid-type": "Enter an expense type.",
  "invalid-amount": "Enter an expense amount of at least $0.01.",
  "invalid-date": "Choose a valid expense date.",
  "insufficient-cash": "There is not enough cash in the vault for that expense.",
  "not-found": "That expense could not be found.",
  forbidden: "Only an owner or admin can manage expenses and vault cash.",
  unavailable: "The expense could not be saved. Try again.",
};

export default async function AdminExpensesPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; from?: string; to?: string; error?: string; saved?: string; edit?: string }>;
}) {
  const admin = await requireAdminCapability("payments");
  const canManage = canEditOrderDetails(admin.role);
  const params = await searchParams;
  const range = readDateRange(params.from, params.to);
  const [cashCents, rows] = await Promise.all([
    getCashBalance(),
    listExpenses({ q: params.q, from: range.from || undefined, to: range.to || undefined }),
  ]);
  const editing = params.edit ? rows.find((row) => row.id === params.edit) ?? null : null;
  const error = params.error ? messages[params.error] : range.error ?? undefined;
  const filtersOn = hasActiveFilters({ q: params.q, from: range.from, to: range.to });
  const today = todayDateString();

  return (
    <div className="admin-catalog admin-expenses">
      <section className="admin-panel-card">
        <h1>Expenses</h1>
        <p>Cash vault only. Card and e-transfer are not changed here.</p>
        <p className="admin-stat-value">{formatCents(cashCents)}</p>
        <p>Cash in vault</p>
        {canManage ? (
          <form className="admin-form" method="post" action="/api/admin/expenses">
            <input type="hidden" name="_action" value="cash" />
            <label>
              Set cash in vault (CAD)
              <input name="cash" inputMode="decimal" required defaultValue={centsToInput(cashCents)} />
            </label>
            <button className="admin-primary" type="submit">Update cash</button>
          </form>
        ) : (
          <p>Only an owner or admin can edit vault cash.</p>
        )}
      </section>

      {params.saved === "1" ? <p className="admin-notice" role="status">Saved.</p> : null}
      {params.saved === "deleted" ? <p className="admin-notice" role="status">Expense deleted. Cash was returned to the vault.</p> : null}
      {error ? <p className="admin-notice admin-notice-error" role="alert">{error}</p> : null}

      {canManage ? (
        <section className="admin-panel-card">
          <h2>{editing ? "Edit expense" : "Add expense"}</h2>
          <form className="admin-form" method="post" action="/api/admin/expenses">
            <input type="hidden" name="_action" value={editing ? "update" : "create"} />
            {editing ? <input type="hidden" name="id" value={editing.id} /> : null}
            <div className="admin-form-grid">
              <label>
                Date of expense (Toronto)
                <input name="expenseDate" type="date" required defaultValue={editing?.expenseDate ?? today} />
              </label>
              <label>
                Type
                <input name="type" required maxLength={120} defaultValue={editing?.type ?? ""} placeholder="Supplies, courier, etc." />
              </label>
              <label>
                Amount (CAD)
                <input name="amount" inputMode="decimal" required defaultValue={editing ? centsToInput(editing.amountCents) : ""} placeholder="20.00" />
              </label>
              <label className="field-wide">
                Note
                <textarea name="note" maxLength={500} rows={3} defaultValue={editing?.note ?? ""} placeholder="Optional" />
              </label>
            </div>
            <div className="admin-form-actions">
              <button className="admin-primary" type="submit">{editing ? "Save expense" : "Add expense"}</button>
              {editing ? <Link className="admin-quiet" href="/admin/expenses">Cancel edit</Link> : null}
            </div>
          </form>
        </section>
      ) : null}

      <form className="admin-filters" method="get">
        <label>
          Search
          <input name="q" defaultValue={params.q ?? ""} placeholder="Type or note" />
        </label>
        {!isTodayFilter(range.from, range.to) ? (
          <a className="admin-quiet" href={todayFilterHref("/admin/expenses", params)}>Today</a>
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
        {filtersOn ? <a className="admin-quiet" href="/admin/expenses">Clear filters</a> : null}
      </form>

      {rows.length === 0 ? (
        <section className="admin-panel-card"><p>No expenses yet.</p></section>
      ) : (
        <div className="admin-table-wrap">
          <table className="admin-table">
            <thead>
              <tr>
                <th>Date (Toronto)</th>
                <th>Type</th>
                <th>Note</th>
                <th>Amount</th>
                <th>Vault before</th>
                <th>Vault after</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => (
                <tr key={row.id}>
                  <td>{formatTorontoCalendarDay(row.expenseDate)}</td>
                  <td>{row.type}</td>
                  <td>{row.note || "—"}</td>
                  <td>{formatCents(row.amountCents)}</td>
                  <td>{formatCents(row.vaultBeforeCents)}</td>
                  <td>{formatCents(row.vaultAfterCents)}</td>
                  <td>
                    {canManage ? (
                      <div className="admin-actions expense-row-actions">
                        <Link className="expense-edit-link" href={`/admin/expenses?edit=${row.id}`}>Edit</Link>
                        <ExpenseDeleteButton id={row.id} />
                      </div>
                    ) : null}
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
