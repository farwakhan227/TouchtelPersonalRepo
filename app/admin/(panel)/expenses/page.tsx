import { formatTorontoCalendarDay } from "@/lib/admin/calendar-date";
import { hasActiveFilters, isTodayFilter, readDateRange, todayDateString, todayFilterHref } from "@/lib/admin/list-filters";
import { canEditOrderDetails } from "@/lib/admin/permissions";
import { ExpenseDeleteButton } from "@/components/admin/expense-delete-button";
import { ExpensePaymentFields } from "@/components/admin/expense-payment-fields";
import { expensePaymentLabels, isExpensePaymentMethod } from "@/lib/admin/expense-payment";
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
  "invalid-payment": "Choose a payment method.",
  "invalid-split": "For a split payment, the Cash, Card machine and E-Transfer amounts must add up to the expense amount.",
  "not-found": "That expense could not be found.",
  forbidden: "Only an owner or admin can manage expenses and vault cash.",
  unavailable: "The expense could not be saved. Try again.",
};

function paymentLabel(row: { paymentMethod: string; cashCents: number; cardCents: number; etransferCents: number }) {
  if (row.paymentMethod !== "split") {
    return isExpensePaymentMethod(row.paymentMethod) ? expensePaymentLabels[row.paymentMethod] : row.paymentMethod;
  }
  const parts = [
    row.cashCents ? `${formatCents(row.cashCents)} cash` : "",
    row.cardCents ? `${formatCents(row.cardCents)} card` : "",
    row.etransferCents ? `${formatCents(row.etransferCents)} e-transfer` : "",
  ].filter(Boolean);
  return `Split: ${parts.join(", ")}`;
}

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
        {/* Cash in vault section hidden for now. Uncomment to show it again.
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
        */}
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
                Date of expense
                <input name="expenseDate" type="date" required defaultValue={editing?.expenseDate ?? today} />
              </label>
              <label>
                Type
                <input name="type" required maxLength={120} defaultValue={editing?.type ?? ""} placeholder="Supplies, courier, etc." />
              </label>
              <ExpensePaymentFields
                key={editing?.id ?? "new"}
                amountCents={editing ? editing.amountCents : null}
                deductFromStats={editing?.deductFromStats ?? false}
                paymentMethod={editing && isExpensePaymentMethod(editing.paymentMethod) ? editing.paymentMethod : "cash"}
                cashCents={editing?.cashCents ?? 0}
                cardCents={editing?.cardCents ?? 0}
                etransferCents={editing?.etransferCents ?? 0}
              />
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
          <table className="admin-table expense-table">
            <thead>
              <tr>
                <th>Date</th>
                <th>Type</th>
                <th>Note</th>
                <th>Amount</th>
                <th>Payment method</th>
                <th>Deducted from balance</th>
                {/* Vault columns hidden with the cash vault. Uncomment to show them again.
                <th>Vault before</th>
                <th>Vault after</th>
                */}
                <th><span className="sr-only">Actions</span></th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => (
                <tr key={row.id}>
                  <td className="expense-nowrap">{formatTorontoCalendarDay(row.expenseDate)}</td>
                  <td>{row.type}</td>
                  <td className="expense-note">{row.note || "—"}</td>
                  <td className="expense-nowrap">{formatCents(row.amountCents)}</td>
                  <td>{paymentLabel(row)}</td>
                  <td>{row.deductFromStats ? "Yes" : "No"}</td>
                  {/* <td>{formatCents(row.vaultBeforeCents)}</td>
                  <td>{formatCents(row.vaultAfterCents)}</td> */}
                  <td className="expense-actions-cell">
                    {canManage ? (
                      <div className="admin-actions expense-row-actions">
                        <Link className="admin-quiet expense-edit-link" href={`/admin/expenses?edit=${row.id}`}>Edit</Link>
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
