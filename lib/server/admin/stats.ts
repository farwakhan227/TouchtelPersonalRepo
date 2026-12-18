import { and, count, desc, eq, gte, isNotNull, isNull, lt, lte, ne, or, sql } from "drizzle-orm";
import { getDb } from "@/db";
import { expenses, orderItems, orderPayments, orders, repairBookings, repairPayments } from "@/db/schema";
import { statsInteger, statsTrendBucket, type StatsPeriod } from "@/lib/admin/stats-period";
import { summarizeRepairChannels, summarizeSalesChannels } from "@/lib/admin/source-stats";
import { requireAdminCapability } from "@/lib/server/admin/access";

export const paymentMethodKeys = ["cash", "card", "etransfer"] as const;
export type PaymentMethodKey = (typeof paymentMethodKeys)[number];

const PAYMENT_METHOD_LABELS: Record<PaymentMethodKey, string> = {
  cash: "Cash",
  card: "Card",
  etransfer: "E-Transfer",
};

function emptyMethodAmounts(): Record<PaymentMethodKey, number> {
  return { cash: 0, card: 0, etransfer: 0 };
}

function isPaymentMethodKey(value: string): value is PaymentMethodKey {
  return value === "cash" || value === "card" || value === "etransfer";
}

/** Map online checkout methods onto cash / card / e-transfer buckets. */
function onlineMethodBucket(method: string): PaymentMethodKey | null {
  if (method === "card") return "card";
  if (method === "etransfer") return "etransfer";
  if (method === "cod") return "cash";
  return null;
}

/**
 * amountCents is what was taken in minus expenses paid with that method (when the expense is
 * ticked "Deduct this from total cash balance"). Shares use the amounts before expenses.
 */
function methodSummaryRows(amounts: Record<PaymentMethodKey, number>, deductions: Record<PaymentMethodKey, number> = emptyMethodAmounts()) {
  const grossCents = paymentMethodKeys.reduce((sum, key) => sum + amounts[key], 0);
  const expensesCents = paymentMethodKeys.reduce((sum, key) => sum + deductions[key], 0);
  return {
    grossCents,
    expensesCents,
    totalCents: grossCents - expensesCents,
    expenseSharePercent: grossCents > 0 ? (expensesCents / grossCents) * 100 : 0,
    methods: paymentMethodKeys.map((key) => {
      const sharePercent = grossCents > 0 ? (amounts[key] / grossCents) * 100 : 0;
      return {
        key,
        label: PAYMENT_METHOD_LABELS[key],
        grossCents: amounts[key],
        expensesCents: deductions[key],
        amountCents: amounts[key] - deductions[key],
        sharePercent,
      };
    }),
  };
}

/** Repair revenue excludes tax when a tax breakdown was saved; older repairs use their final cost. */
const repairRevenueCents = sql`COALESCE(${repairBookings.subtotalCents}, ${repairBookings.finalCostCents})`;

/** Repair revenue date: the Paid date when set (Toronto calendar day), otherwise the day it was marked Completed. */
function repairRevenueInPeriod(period: StatsPeriod) {
  return or(
    and(isNotNull(repairBookings.paidDate), gte(repairBookings.paidDate, period.from), lte(repairBookings.paidDate, period.to)),
    and(isNull(repairBookings.paidDate), gte(repairBookings.completedAt, period.start), lt(repairBookings.completedAt, period.end)),
  );
}

export async function getSalesStats(period: StatsPeriod) {
  await requireAdminCapability("payments");
  if (period.error) throw new Error("Invalid statistics period");
  const paidAt = sql`COALESCE(${orders.paymentPaidAt}, ${orders.paymentVerifiedAt}, ${orders.createdAt})`;
  const validOrders = and(eq(orders.paymentStatus, "paid"), ne(orders.fulfillmentStatus, "cancelled"),
    eq(orders.paymentCurrency, "CAD"), gte(paidAt, period.start), lt(paidAt, period.end));
  const validRepairs = and(eq(repairBookings.status, "completed"), repairRevenueInPeriod(period));
  // lineTotal is the displayed price snapshot, including tax only for inclusive lines.
  const lineRevenue = sql`(${orderItems.lineTotalCents} - CASE WHEN ${orderItems.taxIncluded} THEN ${orderItems.taxCents} ELSE 0 END)`;

  // One consistent read snapshot; never join payment submissions/history (one-to-many).
  return getDb().transaction(async (tx) => {
    const [sales] = await tx.select({ orders: count(), revenue: sql`COALESCE(SUM(${orders.subtotalCents}), 0)`,
      paid: sql`COALESCE(SUM(${orders.totalCents}), 0)`, tax: sql`COALESCE(SUM(${orders.taxCents}), 0)`,
      delivery: sql`COALESCE(SUM(${orders.deliveryCents}), 0)` }).from(orders).where(validOrders);
    const [units] = await tx.select({ units: sql`COALESCE(SUM(${orderItems.quantity}), 0)` }).from(orderItems)
      .innerJoin(orders, eq(orderItems.orderId, orders.id)).where(validOrders);
    const topProducts = await tx.select({ key: sql<string>`COALESCE(${orderItems.productId}, ${orderItems.sku})`,
      name: sql<string>`MAX(${orderItems.productName})`, units: sql`SUM(${orderItems.quantity})`, revenue: sql`SUM(${lineRevenue})` })
      .from(orderItems).innerJoin(orders, eq(orderItems.orderId, orders.id)).where(validOrders)
      .groupBy(sql`COALESCE(${orderItems.productId}, ${orderItems.sku})`).orderBy(desc(sql`SUM(${orderItems.quantity})`), desc(sql`SUM(${lineRevenue})`)).limit(10);
    const [repairs] = await tx.select({ count: count(), revenue: sql`COALESCE(SUM(${repairRevenueCents}), 0)`,
      tax: sql`COALESCE(SUM(${repairBookings.taxCents}), 0)`,
      unpriced: sql`COALESCE(SUM(CASE WHEN ${repairBookings.finalCostCents} IS NULL THEN 1 ELSE 0 END), 0)` })
      .from(repairBookings).where(validRepairs);
    const topServices = await tx.select({ name: repairBookings.serviceType, count: count(), revenue: sql`COALESCE(SUM(${repairRevenueCents}), 0)` })
      .from(repairBookings).where(validRepairs).groupBy(repairBookings.serviceType).orderBy(desc(count()), repairBookings.serviceType).limit(10);
    // Fetch row timestamps and bucket in JS with America/Toronto (SQL LEFT(iso,10) is UTC-day and mis-labels evening sales).
    const salesTrendRows = await tx.select({ date: sql<string>`${paidAt}`, revenue: orders.subtotalCents })
      .from(orders).where(validOrders);
    const repairTrendRows = await tx.select({ date: repairBookings.completedAt, paidDate: repairBookings.paidDate, revenue: repairRevenueCents })
      .from(repairBookings).where(validRepairs);
    const salesSources = await tx.select({
      source: orders.source,
      orders: count(),
      revenue: sql`COALESCE(SUM(${orders.subtotalCents}), 0)`,
    }).from(orders).where(validOrders).groupBy(orders.source);
    const repairSources = await tx.select({
      source: repairBookings.source,
      status: repairBookings.status,
      count: count(),
    }).from(repairBookings).where(and(gte(repairBookings.createdAt, period.start), lt(repairBookings.createdAt, period.end)))
      .groupBy(repairBookings.source, repairBookings.status);
    const trend = new Map<string, { date: string; products: number; repairs: number }>();
    for (const row of salesTrendRows) {
      const key = statsTrendBucket(row.date, period.group);
      if (!key) continue;
      const entry = trend.get(key) ?? { date: key, products: 0, repairs: 0 };
      entry.products += statsInteger(row.revenue);
      trend.set(key, entry);
    }
    for (const row of repairTrendRows) {
      // Paid date (midday UTC stays on the same Toronto day) wins over the completed timestamp.
      const when = row.paidDate ? `${row.paidDate}T17:00:00.000Z` : row.date;
      if (!when) continue;
      const key = statsTrendBucket(when, period.group);
      if (!key) continue;
      const entry = trend.get(key) ?? { date: key, products: 0, repairs: 0 };
      entry.repairs += statsInteger(row.revenue);
      trend.set(key, entry);
    }
    return {
      sales: { orders: statsInteger(sales.orders), units: statsInteger(units.units), revenue: statsInteger(sales.revenue),
        paid: statsInteger(sales.paid), tax: statsInteger(sales.tax), delivery: statsInteger(sales.delivery) },
      repairs: { count: statsInteger(repairs.count), revenue: statsInteger(repairs.revenue), tax: statsInteger(repairs.tax), unpriced: statsInteger(repairs.unpriced) },
      topProducts: topProducts.map(row => ({ ...row, units: statsInteger(row.units), revenue: statsInteger(row.revenue) })),
      topServices: topServices.map(row => ({ ...row, count: statsInteger(row.count), revenue: statsInteger(row.revenue) })),
      trend: [...trend.values()].sort((a, b) => a.date.localeCompare(b.date)),
      channels: summarizeSalesChannels(salesSources.map(row => ({
        source: row.source,
        count: statsInteger(row.orders),
        revenue: statsInteger(row.revenue),
      }))),
      repairChannels: summarizeRepairChannels(repairSources.map(row => ({
        source: row.source,
        status: row.status,
        count: statsInteger(row.count),
      }))),
    };
  });
}

const paidSales = and(eq(orders.paymentStatus, "paid"), ne(orders.fulfillmentStatus, "cancelled"), eq(orders.paymentCurrency, "CAD"));

/**
 * Channel sale summary for the selected stats period.
 * Sales use paid order totals; walk-in repairs use completed final cost.
 */
export async function getDailySaleSummary(period: StatsPeriod) {
  await requireAdminCapability("payments");
  if (period.error) throw new Error("Invalid statistics period");
  const paidAt = sql`COALESCE(${orders.paymentPaidAt}, ${orders.paymentVerifiedAt}, ${orders.createdAt})`;
  const validOrders = and(paidSales, gte(paidAt, period.start), lt(paidAt, period.end));
  const validRepairs = and(
    eq(repairBookings.status, "completed"),
    eq(repairBookings.source, "walk-in"),
    repairRevenueInPeriod(period),
  );

  return getDb().transaction(async (tx) => {
    const salesSources = await tx
      .select({
        source: orders.source,
        revenue: sql`COALESCE(SUM(${orders.totalCents}), 0)`,
      })
      .from(orders)
      .where(validOrders)
      .groupBy(orders.source);
    const [repairRow] = await tx
      .select({ revenue: sql`COALESCE(SUM(${repairBookings.finalCostCents}), 0)` })
      .from(repairBookings)
      .where(validRepairs);

    let saleOnlineCents = 0;
    let saleInStoreCents = 0;
    for (const row of salesSources) {
      const amount = statsInteger(row.revenue);
      if (row.source === "online") saleOnlineCents = amount;
      if (row.source === "walk-in") saleInStoreCents = amount;
    }
    // Expenses marked "Deduct from total in Stats", by expense date (Toronto calendar day).
    const [expenseRow] = await tx
      .select({ amount: sql`COALESCE(SUM(${expenses.amountCents}), 0)` })
      .from(expenses)
      .where(and(eq(expenses.deductFromStats, true), gte(expenses.expenseDate, period.from), lte(expenses.expenseDate, period.to)));

    const repairInStoreCents = statsInteger(repairRow?.revenue);
    const grossCents = repairInStoreCents + saleOnlineCents + saleInStoreCents;
    const expensesCents = statsInteger(expenseRow?.amount);
    const totalCents = grossCents - expensesCents;
    const channels = [
      { key: "repairInStore" as const, label: "Repair in-store", amountCents: repairInStoreCents },
      { key: "saleOnline" as const, label: "Sale online", amountCents: saleOnlineCents },
      { key: "saleInStore" as const, label: "Sale in-store", amountCents: saleInStoreCents },
    ].map((row) => ({
      ...row,
      sharePercent: grossCents > 0 ? (row.amountCents / grossCents) * 100 : 0,
    }));
    return {
      from: period.from,
      to: period.to,
      repairInStoreCents,
      saleOnlineCents,
      saleInStoreCents,
      grossCents,
      expensesCents,
      totalCents,
      channels,
    };
  });
}

/**
 * Cash / card / e-transfer totals for the selected period.
 * Walk-in order tenders and repair payments use payment rows; online paid orders use checkout method
 * (COD counts as cash).
 */
export async function getPaymentMethodSummary(period: StatsPeriod) {
  await requireAdminCapability("payments");
  if (period.error) throw new Error("Invalid statistics period");
  const paidAt = sql`COALESCE(${orders.paymentPaidAt}, ${orders.paymentVerifiedAt}, ${orders.createdAt})`;
  const amounts = emptyMethodAmounts();

  return getDb().transaction(async (tx) => {
    const walkInTenders = await tx
      .select({
        method: orderPayments.method,
        revenue: sql`COALESCE(SUM(${orderPayments.amountCents}), 0)`,
      })
      .from(orderPayments)
      .innerJoin(orders, eq(orderPayments.orderId, orders.id))
      .where(and(
        ne(orders.fulfillmentStatus, "cancelled"),
        gte(orderPayments.createdAt, period.start),
        lt(orderPayments.createdAt, period.end),
      ))
      .groupBy(orderPayments.method);

    const repairTenders = await tx
      .select({
        method: repairPayments.method,
        revenue: sql`COALESCE(SUM(${repairPayments.amountCents}), 0)`,
      })
      .from(repairPayments)
      .innerJoin(repairBookings, eq(repairPayments.repairId, repairBookings.id))
      .where(and(
        ne(repairBookings.status, "cancelled"),
        gte(repairPayments.createdAt, period.start),
        lt(repairPayments.createdAt, period.end),
      ))
      .groupBy(repairPayments.method);

    const onlinePaid = await tx
      .select({
        method: orders.paymentMethod,
        revenue: sql`COALESCE(SUM(${orders.totalCents}), 0)`,
      })
      .from(orders)
      .where(and(
        paidSales,
        eq(orders.source, "online"),
        gte(paidAt, period.start),
        lt(paidAt, period.end),
      ))
      .groupBy(orders.paymentMethod);

    // Expenses ticked "Deduct this from total cash balance", by expense date and the method used to pay.
    const [expenseRow] = await tx
      .select({
        cash: sql`COALESCE(SUM(${expenses.cashCents}), 0)`,
        card: sql`COALESCE(SUM(${expenses.cardCents}), 0)`,
        etransfer: sql`COALESCE(SUM(${expenses.etransferCents}), 0)`,
      })
      .from(expenses)
      .where(and(eq(expenses.deductFromStats, true), gte(expenses.expenseDate, period.from), lte(expenses.expenseDate, period.to)));
    const deductions = {
      cash: statsInteger(expenseRow?.cash),
      card: statsInteger(expenseRow?.card),
      etransfer: statsInteger(expenseRow?.etransfer),
    };

    for (const row of [...walkInTenders, ...repairTenders]) {
      if (!isPaymentMethodKey(row.method)) continue;
      amounts[row.method] += statsInteger(row.revenue);
    }
    for (const row of onlinePaid) {
      const bucket = onlineMethodBucket(row.method);
      if (!bucket) continue;
      amounts[bucket] += statsInteger(row.revenue);
    }

    return {
      from: period.from,
      to: period.to,
      ...methodSummaryRows(amounts, deductions),
    };
  });
}

/** All-time source totals for the dashboard. Sales use the same paid, non-cancelled rule as the stats page. */
export async function getSourceSnapshot() {
  return getDb().transaction(async (tx) => {
    const salesSources = await tx.select({
      source: orders.source,
      orders: count(),
      revenue: sql`COALESCE(SUM(${orders.subtotalCents}), 0)`,
    }).from(orders).where(paidSales).groupBy(orders.source);
    const repairSources = await tx.select({
      source: repairBookings.source,
      status: repairBookings.status,
      count: count(),
    }).from(repairBookings).groupBy(repairBookings.source, repairBookings.status);
    return {
      channels: summarizeSalesChannels(salesSources.map(row => ({
        source: row.source,
        count: statsInteger(row.orders),
        revenue: statsInteger(row.revenue),
      }))),
      repairs: summarizeRepairChannels(repairSources.map(row => ({
        source: row.source,
        status: row.status,
        count: statsInteger(row.count),
      }))),
    };
  });
}
