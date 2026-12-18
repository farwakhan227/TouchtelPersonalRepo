import { and, desc, eq, gte, lte, sql } from "drizzle-orm";
import { getDb, type DatabaseTransaction } from "@/db";
import { affectedRows } from "@/db/result";
import { cashVault, expenses } from "@/db/schema";
import { torontoDateOf } from "@/lib/admin/calendar-date";
import { isExpensePaymentMethod } from "@/lib/admin/expense-payment";
import { cleanText } from "@/lib/server/catalog/text";

export class ExpenseError extends Error {
  constructor(readonly code: string) {
    super(code);
    this.name = "ExpenseError";
  }
}

function readMoney(value: unknown) {
  const text = String(value ?? "").trim();
  if (!/^\d+(\.\d{1,3})?$/.test(text)) return null;
  const [whole, fraction = ""] = text.split(".");
  const cents = Number(whole) * 1000 + Number(fraction.padEnd(3, "0").slice(0, 3));
  return Number.isSafeInteger(cents) ? cents : null;
}

function readDate(value: FormDataEntryValue | null) {
  const date = cleanText(value, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return null;
  const parsed = new Date(`${date}T12:00:00Z`);
  if (Number.isNaN(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== date) return null;
  return date;
}

/**
 * How the expense was paid. A single method takes the whole amount; split takes the
 * Cash / Card machine / E-Transfer amounts, which must add up to the expense amount.
 */
function readPayment(form: FormData, amountCents: number) {
  const method = String(form.get("paymentMethod") ?? "cash");
  if (!isExpensePaymentMethod(method)) throw new ExpenseError("invalid-payment");
  if (method !== "split") {
    return {
      paymentMethod: method,
      cashCents: method === "cash" ? amountCents : 0,
      cardCents: method === "card" ? amountCents : 0,
      etransferCents: method === "etransfer" ? amountCents : 0,
    };
  }
  const part = (key: string) => {
    const text = String(form.get(key) ?? "").trim();
    if (!text) return 0;
    const cents = readMoney(text);
    if (cents == null) throw new ExpenseError("invalid-split");
    return cents;
  };
  const cashCents = part("splitCash");
  const cardCents = part("splitCard");
  const etransferCents = part("splitEtransfer");
  if (cashCents + cardCents + etransferCents !== amountCents) throw new ExpenseError("invalid-split");
  return { paymentMethod: method, cashCents, cardCents, etransferCents };
}

async function ensureVault(tx: DatabaseTransaction) {
  const [row] = await tx.select().from(cashVault).where(eq(cashVault.id, 1)).limit(1).for("update");
  if (row) return row;
  const now = new Date().toISOString();
  await tx.insert(cashVault).values({ id: 1, cashCents: 0, updatedAt: now });
  return { id: 1, cashCents: 0, updatedAt: now };
}

export async function getCashBalance() {
  try {
    getDb();
  } catch {
    return 0;
  }
  const [row] = await getDb().select({ cashCents: cashVault.cashCents }).from(cashVault).where(eq(cashVault.id, 1)).limit(1);
  return row?.cashCents ?? 0;
}

export async function listExpenses(filters: { q?: string; from?: string; to?: string } = {}) {
  const conditions = [];
  const q = filters.q?.trim() ?? "";
  if (q) {
    const pattern = `%${q.replace(/[%_]/g, "")}%`;
    conditions.push(sql`(${expenses.type} LIKE ${pattern} OR ${expenses.note} LIKE ${pattern})`);
  }
  if (filters.from && /^\d{4}-\d{2}-\d{2}$/.test(filters.from)) conditions.push(gte(expenses.expenseDate, filters.from));
  if (filters.to && /^\d{4}-\d{2}-\d{2}$/.test(filters.to)) conditions.push(lte(expenses.expenseDate, filters.to));
  return getDb()
    .select()
    .from(expenses)
    .where(conditions.length ? and(...conditions) : undefined)
    .orderBy(desc(expenses.expenseDate), desc(expenses.createdAt))
    .limit(200);
}

export async function getExpense(id: string) {
  if (!/^[A-Za-z0-9-]{36}$/.test(id)) return null;
  const [row] = await getDb().select().from(expenses).where(eq(expenses.id, id)).limit(1);
  return row ?? null;
}

export async function setCashBalance(form: FormData, adminId: string) {
  void adminId;
  const cashCents = readMoney(form.get("cash"));
  if (cashCents == null || cashCents < 0) throw new ExpenseError("invalid-cash");
  const now = new Date().toISOString();
  await getDb().transaction(async (tx) => {
    await ensureVault(tx);
    await tx.update(cashVault).set({ cashCents, updatedAt: now }).where(eq(cashVault.id, 1));
  });
}

export async function createExpense(form: FormData, adminId: string) {
  const expenseDate = readDate(form.get("expenseDate")) ?? torontoDateOf(new Date().toISOString());
  const type = cleanText(form.get("type"), 120);
  const note = cleanText(form.get("note"), 500) || null;
  const amountCents = readMoney(form.get("amount"));
  const deductFromStats = form.get("deductFromStats") === "1";
  if (!type) throw new ExpenseError("invalid-type");
  if (amountCents == null || amountCents < 1) throw new ExpenseError("invalid-amount");
  const payment = readPayment(form, amountCents);
  const now = new Date().toISOString();
  const id = crypto.randomUUID();
  await getDb().transaction(async (tx) => {
    const vault = await ensureVault(tx);
    // The cash vault is hidden in the admin, so it no longer blocks expenses. It may go below zero.
    const vaultAfterCents = vault.cashCents - amountCents;
    await tx.insert(expenses).values({
      id,
      expenseDate,
      type,
      note,
      amountCents,
      vaultBeforeCents: vault.cashCents,
      vaultAfterCents,
      deductFromStats,
      ...payment,
      adminId,
      createdAt: now,
      updatedAt: now,
    });
    await tx.update(cashVault).set({ cashCents: vaultAfterCents, updatedAt: now }).where(eq(cashVault.id, 1));
  });
  return id;
}

export async function updateExpense(form: FormData, adminId: string) {
  void adminId;
  const id = cleanText(form.get("id"), 80);
  const current = await getExpense(id);
  if (!current) throw new ExpenseError("not-found");
  const expenseDate = readDate(form.get("expenseDate"));
  const type = cleanText(form.get("type"), 120);
  const note = cleanText(form.get("note"), 500) || null;
  const amountCents = readMoney(form.get("amount"));
  const deductFromStats = form.get("deductFromStats") === "1";
  if (!expenseDate) throw new ExpenseError("invalid-date");
  if (!type) throw new ExpenseError("invalid-type");
  if (amountCents == null || amountCents < 1) throw new ExpenseError("invalid-amount");
  const payment = readPayment(form, amountCents);
  const now = new Date().toISOString();
  await getDb().transaction(async (tx) => {
    const vault = await ensureVault(tx);
    const restored = vault.cashCents + current.amountCents;
    const vaultAfterCents = restored - amountCents;
    const updated = await tx
      .update(expenses)
      .set({
        expenseDate,
        type,
        note,
        amountCents,
        vaultBeforeCents: restored,
        vaultAfterCents,
        deductFromStats,
        ...payment,
        updatedAt: now,
      })
      .where(eq(expenses.id, current.id));
    if (affectedRows(updated) !== 1) throw new ExpenseError("not-found");
    await tx.update(cashVault).set({ cashCents: vaultAfterCents, updatedAt: now }).where(eq(cashVault.id, 1));
  });
}

export async function deleteExpense(id: string) {
  const current = await getExpense(id);
  if (!current) throw new ExpenseError("not-found");
  const now = new Date().toISOString();
  await getDb().transaction(async (tx) => {
    const vault = await ensureVault(tx);
    const deleted = await tx.delete(expenses).where(eq(expenses.id, current.id));
    if (affectedRows(deleted) !== 1) throw new ExpenseError("not-found");
    await tx.update(cashVault).set({ cashCents: vault.cashCents + current.amountCents, updatedAt: now }).where(eq(cashVault.id, 1));
  });
}
