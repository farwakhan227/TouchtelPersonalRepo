import { getDb, type DatabaseTransaction } from "@/db";
import { orderItems, orderPayments, orders, repairBookings, storeCustomers } from "@/db/schema";
import { likeColumn, likePattern } from "@/lib/server/catalog/text";
import { OrderError } from "@/lib/server/orders/errors";
import { summarizeProductNames } from "@/lib/orders/product-summary";
import { and, asc, desc, eq, gte, inArray, lt, ne, sql } from "drizzle-orm";

type CustomerWriter = Pick<DatabaseTransaction, "insert" | "select">;

export async function findOrCreateStoreCustomer(tx: CustomerWriter, input: { name: string; phone: string | null; email: string | null }) {
  if (input.email) {
    const [existing] = await tx.select({ id: storeCustomers.id }).from(storeCustomers).where(eq(storeCustomers.email, input.email)).limit(1);
    if (existing) return existing.id;
  }
  const id = crypto.randomUUID();
  const now = new Date().toISOString();
  await tx.insert(storeCustomers).values({
    id,
    name: input.name,
    phone: input.phone,
    email: input.email,
    createdAt: now,
    updatedAt: now,
  });
  return id;
}

export class CustomerFormError extends Error {
  constructor(readonly code: "name" | "email" | "phone" | "exists") {
    super(code);
  }
}

/** Add an in-store customer from the admin form. Name is required; phone and email are optional. */
export async function createStoreCustomer(input: { name: string; phone: string; email: string }) {
  const name = input.name.replace(/\s+/g, " ").trim().slice(0, 120);
  const email = input.email.trim().toLowerCase().slice(0, 180);
  const phone = input.phone.replace(/\s+/g, " ").trim();
  if (name.length < 2) throw new CustomerFormError("name");
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new CustomerFormError("email");
  if (phone) {
    const digits = phone.replace(/\D/g, "");
    if (phone.length > 40 || digits.length < 7 || digits.length > 15 || !/^\+?[\d\s().-]+$/.test(phone)) throw new CustomerFormError("phone");
  }
  const db = getDb();
  if (email) {
    const [existing] = await db.select({ id: storeCustomers.id }).from(storeCustomers).where(eq(storeCustomers.email, email)).limit(1);
    if (existing) throw new CustomerFormError("exists");
  }
  const id = crypto.randomUUID();
  const now = new Date().toISOString();
  await db.insert(storeCustomers).values({ id, name, phone: phone || null, email: email || null, createdAt: now, updatedAt: now });
  return id;
}

export async function searchStoreCustomers(query: string) {
  const term = query.replace(/\s+/g, " ").trim().slice(0, 80);
  if (!term) return [];
  const pattern = likePattern(term);
  return getDb()
    .select({ id: storeCustomers.id, name: storeCustomers.name, phone: storeCustomers.phone, email: storeCustomers.email })
    .from(storeCustomers)
    .where(sql`(${likeColumn(storeCustomers.name, pattern)} OR ${likeColumn(storeCustomers.phone, pattern)} OR ${likeColumn(storeCustomers.email, pattern)})`)
    .orderBy(asc(storeCustomers.name))
    .limit(20);
}

export async function getStoreCustomerRecord(id: string) {
  if (!/^[A-Za-z0-9-]{36}$/.test(id)) return null;
  const [row] = await getDb().select().from(storeCustomers).where(eq(storeCustomers.id, id)).limit(1);
  return row ?? null;
}

const openOrder = ne(orders.fulfillmentStatus, "cancelled");

function amount(value: unknown) {
  const parsed = Number(value ?? 0);
  return Number.isFinite(parsed) ? parsed : 0;
}

export async function listStoreCustomers(
  query: string,
  range: { startIso?: string | null; endIso?: string | null } = {},
  payment: "paid" | "unpaid" | "" = "",
) {
  const term = query.replace(/\s+/g, " ").trim().slice(0, 80);
  const pattern = term ? likePattern(term) : null;
  const conditions = [];
  if (pattern) {
    conditions.push(
      sql`(${likeColumn(storeCustomers.name, pattern)} OR ${likeColumn(storeCustomers.phone, pattern)} OR ${likeColumn(storeCustomers.email, pattern)})`,
    );
  }
  if (range.startIso) conditions.push(gte(storeCustomers.createdAt, range.startIso));
  if (range.endIso) conditions.push(lt(storeCustomers.createdAt, range.endIso));
  // Unpaid = the customer still owes a balance on non-cancelled sales; Paid = nothing owed.
  const owed = sql`(coalesce((select sum(orders.total_cents) from orders where orders.store_customer_id = store_customers.id and orders.fulfillment_status <> 'cancelled'), 0) - coalesce((select sum(order_payments.amount_cents) from order_payments inner join orders on orders.id = order_payments.order_id where orders.store_customer_id = store_customers.id and orders.fulfillment_status <> 'cancelled'), 0))`;
  if (payment === "unpaid") conditions.push(sql`${owed} > 0`);
  if (payment === "paid") conditions.push(sql`${owed} <= 0`);
  const rows = await getDb()
    .select({
      id: storeCustomers.id,
      name: storeCustomers.name,
      phone: storeCustomers.phone,
      email: storeCustomers.email,
      purchases: sql<number>`coalesce((select sum(orders.total_cents) from orders where orders.store_customer_id = store_customers.id and orders.fulfillment_status <> 'cancelled'), 0)`,
      paid: sql<number>`coalesce((select sum(order_payments.amount_cents) from order_payments inner join orders on orders.id = order_payments.order_id where orders.store_customer_id = store_customers.id and orders.fulfillment_status <> 'cancelled'), 0)`,
      repairs: sql<number>`(select count(*) from repair_bookings where repair_bookings.store_customer_id = store_customers.id)`,
    })
    .from(storeCustomers)
    .where(conditions.length ? and(...conditions) : undefined)
    .orderBy(asc(storeCustomers.name))
    .limit(200);
  return rows.map((row) => {
    const purchases = amount(row.purchases);
    const paid = amount(row.paid);
    return { ...row, purchases, paid, pending: purchases - paid, repairs: amount(row.repairs) };
  });
}

export async function storeCustomerHistory(id: string) {
  const customer = await getStoreCustomerRecord(id);
  if (!customer) return null;
  const sales = await getDb()
    .select({
      id: orders.id,
      orderNumber: orders.orderNumber,
      createdAt: orders.createdAt,
      totalCents: orders.totalCents,
      paymentStatus: orders.paymentStatus,
      fulfillmentStatus: orders.fulfillmentStatus,
    })
    .from(orders)
    .where(eq(orders.storeCustomerId, id))
    .orderBy(desc(orders.createdAt));
  const payments = await getDb()
    .select({
      id: orderPayments.id,
      orderId: orders.id,
      orderNumber: orders.orderNumber,
      method: orderPayments.method,
      amountCents: orderPayments.amountCents,
      note: orderPayments.note,
      createdAt: orderPayments.createdAt,
      fulfillmentStatus: orders.fulfillmentStatus,
    })
    .from(orderPayments)
    .innerJoin(orders, eq(orders.id, orderPayments.orderId))
    .where(eq(orders.storeCustomerId, id))
    .orderBy(desc(orderPayments.createdAt));
  const repairs = await getDb()
    .select({
      id: repairBookings.id,
      repairNumber: repairBookings.repairNumber,
      createdAt: repairBookings.createdAt,
      status: repairBookings.status,
      deviceType: repairBookings.deviceType,
      model: repairBookings.model,
    })
    .from(repairBookings)
    .where(eq(repairBookings.storeCustomerId, id))
    .orderBy(desc(repairBookings.createdAt));
  const paidByOrder = new Map<string, number>();
  for (const payment of payments) {
    if (payment.fulfillmentStatus === "cancelled") continue;
    paidByOrder.set(payment.orderId, (paidByOrder.get(payment.orderId) ?? 0) + payment.amountCents);
  }
  const openSales = sales.filter((sale) => sale.fulfillmentStatus !== "cancelled");
  const purchases = openSales.reduce((sum, sale) => sum + sale.totalCents, 0);
  const paid = openSales.reduce((sum, sale) => sum + (paidByOrder.get(sale.id) ?? 0), 0);
  const saleIds = sales.map((sale) => sale.id);
  const itemRows = saleIds.length
    ? await getDb()
        .select({ orderId: orderItems.orderId, productName: orderItems.productName })
        .from(orderItems)
        .where(inArray(orderItems.orderId, saleIds))
    : [];
  const productsByOrder = new Map<string, string[]>();
  for (const item of itemRows) {
    const list = productsByOrder.get(item.orderId) ?? [];
    if (item.productName?.trim()) list.push(item.productName.trim());
    productsByOrder.set(item.orderId, list);
  }
  return {
    customer,
    purchases,
    paid,
    pending: purchases - paid,
    repairs: repairs.length,
    sales: sales.map((sale) => ({
      ...sale,
      paidCents: paidByOrder.get(sale.id) ?? 0,
      productNames: summarizeProductNames(productsByOrder.get(sale.id) ?? []),
    })),
    payments: payments.filter((payment) => payment.fulfillmentStatus !== "cancelled"),
    repairRows: repairs,
  };
}

type StorePaymentInput = {
  orderId: string;
  method: string;
  amountCents: number;
  note?: string | null;
  storeCustomerId?: string | null;
};

export async function listOpenStoreSales(customerId: string) {
  if (!/^[A-Za-z0-9-]{36}$/.test(customerId)) return [];
  const sales = await getDb()
    .select({
      id: orders.id,
      orderNumber: orders.orderNumber,
      createdAt: orders.createdAt,
      totalCents: orders.totalCents,
    })
    .from(orders)
    .where(and(eq(orders.storeCustomerId, customerId), ne(orders.fulfillmentStatus, "cancelled")))
    .orderBy(asc(orders.createdAt));
  if (!sales.length) return [];
  const paymentRows = await getDb()
    .select({ orderId: orderPayments.orderId, amountCents: orderPayments.amountCents })
    .from(orderPayments)
    .where(inArray(orderPayments.orderId, sales.map((sale) => sale.id)));
  const paidByOrder = new Map<string, number>();
  for (const payment of paymentRows) paidByOrder.set(payment.orderId, (paidByOrder.get(payment.orderId) ?? 0) + payment.amountCents);
  return sales.flatMap((sale) => {
    const paidCents = paidByOrder.get(sale.id) ?? 0;
    const remainingCents = sale.totalCents - paidCents;
    return remainingCents > 0 ? [{ ...sale, paidCents, remainingCents }] : [];
  });
}

export async function applyStorePayment(tx: DatabaseTransaction, input: StorePaymentInput) {
  if (!/^[A-Za-z0-9-]{36}$/.test(input.orderId)) throw new OrderError("not-found");
  if (input.method !== "cash" && input.method !== "card" && input.method !== "etransfer") throw new OrderError("invalid-payment");
  if (!Number.isInteger(input.amountCents) || input.amountCents < 1) throw new OrderError("invalid-payment");
  const note = input.note?.trim() ? input.note.trim().slice(0, 500) : null;
  const [order] = await tx.select().from(orders).where(eq(orders.id, input.orderId)).limit(1).for("update");
  if (!order || !order.storeCustomerId) throw new OrderError("not-found");
  if (input.storeCustomerId && order.storeCustomerId !== input.storeCustomerId) throw new OrderError("invalid-balance");
  if (order.fulfillmentStatus === "cancelled") throw new OrderError("invalid-payment");
  const [paidRow] = await tx
    .select({ paid: sql<number>`coalesce(sum(${orderPayments.amountCents}), 0)` })
    .from(orderPayments)
    .where(eq(orderPayments.orderId, order.id));
  const paid = Number(paidRow?.paid ?? 0);
  const pending = order.totalCents - paid;
  if (input.amountCents > pending) throw new OrderError("invalid-balance");
  const now = new Date().toISOString();
  await tx.insert(orderPayments).values({
    id: crypto.randomUUID(),
    orderId: order.id,
    method: input.method,
    amountCents: input.amountCents,
    providerPaymentId: null,
    note,
    createdAt: now,
  });
  const nextPaid = paid + input.amountCents;
  const paymentStatus = nextPaid >= order.totalCents ? "paid" : "pending";
  await tx.update(orders).set({
    paymentStatus,
    paymentPaidAt: paymentStatus === "paid" ? now : null,
    updatedAt: now,
  }).where(and(eq(orders.id, order.id), openOrder));
  return { orderId: order.id, storeCustomerId: order.storeCustomerId, pendingCents: order.totalCents - nextPaid, paymentStatus };
}

export async function recordStorePayment(orderId: string, method: string, amountCents: number, note?: string | null) {
  return getDb().transaction(async (tx) => applyStorePayment(tx, { orderId, method, amountCents, note }));
}
