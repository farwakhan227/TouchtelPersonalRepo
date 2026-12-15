import { productPricing } from "@/lib/catalog/pricing";
import { findOrCreateStoreCustomer, applyStorePayment } from "@/lib/server/customers/store";
import { ORDER_DEDUCTION_REASON, orderAdjustmentNote } from "@/lib/orders/status";
import { replaceTorontoDate, torontoToday } from "@/lib/admin/calendar-date";
import { getDb, type DatabaseTransaction } from "@/db";
import { affectedRows, isDuplicateKey, isRetryableLock } from "@/db/result";
import { inventoryAdjustments, orderItems, orderPayments, orderStatusHistory, orders, productImages, products, storeCustomers } from "@/db/schema";
import { defaultTaxRate } from "@/lib/server/catalog/settings";
import { likeColumn, likePattern } from "@/lib/server/catalog/text";
import { OrderError } from "@/lib/server/orders/errors";
import { hashSessionToken } from "@/lib/server/session";
import { and, asc, desc, eq, inArray, isNull, sql } from "drizzle-orm";
import { contact } from "@/lib/contact";

const MAX_LINES = 20;
const MAX_QUANTITY = 99;
const STORE_ADDRESS = {
  addressLine1: contact.addressLine,
  city: "Scarborough",
  region: "Ontario",
  postalCode: "M1V 5P6",
  country: "Canada",
};

export type WalkInPaymentMethod = "cash" | "card" | "etransfer";

type WalkInLine = {
  id: string;
  quantity: number;
  tax: boolean;
  /** Cashier-edited unit price in cents (may differ from catalog). */
  unitPriceCents: number;
  /** Cashier-edited tax amount for the line in cents. */
  taxCents: number;
};
type WalkInPayment = { method: WalkInPaymentMethod; amountCents: number };
type PriorPayment = { orderId: string; method: WalkInPaymentMethod; amountCents: number };

export type WalkInDiscount =
  | { type: "none" }
  | { type: "fixed"; amountCents: number }
  | { type: "percent"; percent: number };

export type WalkInCustomer =
  | { mode: "walk-in" }
  | { mode: "existing"; id: string }
  | { mode: "new"; save: boolean; name: string; phone: string | null; email: string | null };

export type WalkInSaleInput = {
  customerName: string;
  customerEmail: string;
  customerPhone: string;
  customer: WalkInCustomer;
  saleKey: string;
  saleDate: string;
  lines: WalkInLine[];
  payments: WalkInPayment[];
  priorPayments: PriorPayment[];
  paymentNote: string | null;
  discount: WalkInDiscount;
  /** When set, replaces the calculated sale total (CAD cents). */
  totalOverrideCents: number | null;
};

type WalkInTotals = {
  discountCents: number;
  voucherPercent: number | null;
  subtotalCents: number;
  taxCents: number;
  totalCents: number;
};

const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

/** Calendar date for the sale (Toronto). Defaults to today when omitted. */
function readSaleDate(value: unknown, now = Date.now()) {
  const today = torontoToday(new Date(now));
  const raw = String(value ?? "").trim();
  const saleDate = raw || today;
  if (!DATE_PATTERN.test(saleDate)) throw new OrderError("invalid-sale-date");
  const parsed = new Date(`${saleDate}T12:00:00Z`);
  if (Number.isNaN(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== saleDate) throw new OrderError("invalid-sale-date");
  if (Number(saleDate.slice(0, 4)) < 2020) throw new OrderError("invalid-sale-date");
  if (saleDate > today) throw new OrderError("invalid-sale-date");
  return saleDate;
}

function saleTimestamp(saleDate: string, now = Date.now()) {
  const instant = new Date(now);
  if (saleDate === torontoToday(instant)) return instant.toISOString();
  const iso = replaceTorontoDate(instant.toISOString(), saleDate);
  if (!iso) throw new OrderError("invalid-sale-date");
  return iso;
}

function text(value: unknown, max: number) {
  return String(value ?? "").replace(/\s+/g, " ").trim().slice(0, max);
}

function normalizeSalePhone(value: string) {
  const compact = value.replace(/\s+/g, " ").trim();
  if (!compact) return "";
  const digits = compact.replace(/\D/g, "");
  if (compact.length > 40 || digits.length < 7 || digits.length > 15 || !/^\+?[\d\s().-]+$/.test(compact)) return null;
  return compact;
}

function readDiscount(value: unknown): WalkInDiscount {
  if (value == null) return { type: "none" };
  if (!value || typeof value !== "object") throw new OrderError("invalid-discount");
  const row = value as Record<string, unknown>;
  if (row.type == null || row.type === "none") return { type: "none" };
  if (row.type === "fixed") {
    if (typeof row.amountCents !== "number" || !Number.isInteger(row.amountCents) || row.amountCents < 1) throw new OrderError("invalid-discount");
    return { type: "fixed", amountCents: row.amountCents };
  }
  if (row.type === "percent") {
    if (typeof row.percent !== "number" || !Number.isInteger(row.percent) || row.percent < 1 || row.percent > 100) throw new OrderError("invalid-discount");
    return { type: "percent", percent: row.percent };
  }
  throw new OrderError("invalid-discount");
}

function applyWalkInDiscount(subtotalCents: number, taxCents: number, discount: WalkInDiscount): WalkInTotals {
  let discountCents = 0;
  let voucherPercent: number | null = null;
  if (discount.type === "percent") {
    voucherPercent = discount.percent;
    discountCents = Number((BigInt(subtotalCents) * BigInt(discount.percent)) / BigInt(100));
  } else if (discount.type === "fixed") {
    discountCents = discount.amountCents;
  }
  if (discountCents > subtotalCents) throw new OrderError("invalid-discount");
  const netSubtotal = subtotalCents - discountCents;
  const netTax = subtotalCents === 0 ? 0 : Number((BigInt(taxCents) * BigInt(netSubtotal)) / BigInt(subtotalCents));
  const totalCents = netSubtotal + netTax;
  if (![discountCents, netSubtotal, netTax, totalCents].every(Number.isSafeInteger)) throw new OrderError("invalid-discount");
  if (discount.type !== "none" && totalCents < 1) throw new OrderError("invalid-discount");
  return { discountCents, voucherPercent, subtotalCents: netSubtotal, taxCents: netTax, totalCents };
}

function readTotalOverride(value: unknown): number | null {
  if (value == null || value === "") return null;
  if (typeof value !== "number" || !Number.isInteger(value) || value < 1 || !Number.isSafeInteger(value)) {
    throw new OrderError("invalid-total");
  }
  return value;
}

/** Apply an optional cashier-edited total while keeping order money fields coherent. */
export function applyTotalOverride(totals: WalkInTotals, overrideCents: number | null): WalkInTotals {
  if (overrideCents == null || overrideCents === totals.totalCents) return totals;
  if (overrideCents < 1 || !Number.isSafeInteger(overrideCents)) throw new OrderError("invalid-total");
  const calculated = totals.totalCents;
  if (overrideCents < calculated) {
    const discountCents = totals.discountCents + (calculated - overrideCents);
    if (!Number.isSafeInteger(discountCents) || discountCents < 0) throw new OrderError("invalid-total");
    return { ...totals, discountCents, totalCents: overrideCents };
  }
  const subtotalCents = totals.subtotalCents + (overrideCents - calculated);
  if (!Number.isSafeInteger(subtotalCents) || subtotalCents < 0) throw new OrderError("invalid-total");
  return { ...totals, subtotalCents, totalCents: overrideCents };
}

function readMoneyCents(value: unknown, code: "invalid-price" | "invalid-tax") {
  if (typeof value !== "number" || !Number.isInteger(value) || value < 0 || !Number.isSafeInteger(value)) {
    throw new OrderError(code);
  }
  return value;
}

function readLines(items: unknown): WalkInLine[] {
  if (!Array.isArray(items) || items.length === 0) throw new OrderError("empty-cart");
  if (items.length > MAX_LINES) throw new OrderError("invalid-quantity");
  const merged = new Map<string, WalkInLine>();
  for (const entry of items) {
    if (!entry || typeof entry !== "object") throw new OrderError("invalid-quantity");
    const row = entry as Record<string, unknown>;
    const id = text(row.id, 80);
    if (!/^[A-Za-z0-9-]+$/.test(id)) throw new OrderError("invalid-quantity");
    const quantity = row.quantity;
    if (typeof quantity !== "number" || !Number.isInteger(quantity) || quantity < 1 || quantity > MAX_QUANTITY) {
      throw new OrderError("invalid-quantity");
    }
    if (typeof row.tax !== "boolean") throw new OrderError("invalid-tax");
    const unitPriceCents = readMoneyCents(row.unitPriceCents, "invalid-price");
    const taxCents = row.tax ? readMoneyCents(row.taxCents, "invalid-tax") : 0;
    if (!row.tax && taxCents !== 0) throw new OrderError("invalid-tax");
    const lineTotalCents = unitPriceCents * quantity;
    if (!Number.isSafeInteger(lineTotalCents)) throw new OrderError("invalid-price");
    const current = merged.get(id);
    if (current) {
      if (current.tax !== row.tax || current.unitPriceCents !== unitPriceCents) throw new OrderError("invalid-tax");
      const nextQty = current.quantity + quantity;
      if (nextQty > MAX_QUANTITY) throw new OrderError("invalid-quantity");
      const nextTax = current.taxCents + taxCents;
      if (!Number.isSafeInteger(nextTax)) throw new OrderError("invalid-tax");
      merged.set(id, { id, quantity: nextQty, tax: row.tax, unitPriceCents, taxCents: nextTax });
      continue;
    }
    merged.set(id, { id, quantity, tax: row.tax, unitPriceCents, taxCents });
  }
  return [...merged.values()];
}

function readPayments(value: unknown, allowEmpty: boolean): WalkInPayment[] {
  if (!Array.isArray(value) || value.length > 3) throw new OrderError("invalid-payment");
  if (value.length === 0) {
    if (!allowEmpty) throw new OrderError("invalid-payment");
    return [];
  }
  const totals = new Map<WalkInPaymentMethod, number>();
  for (const entry of value) {
    if (!entry || typeof entry !== "object") throw new OrderError("invalid-payment");
    const row = entry as Record<string, unknown>;
    if (row.method !== "cash" && row.method !== "card" && row.method !== "etransfer") throw new OrderError("invalid-payment");
    const amountCents = row.amountCents;
    if (typeof amountCents !== "number" || !Number.isInteger(amountCents) || amountCents < 1) throw new OrderError("invalid-payment");
    const next = (totals.get(row.method) ?? 0) + amountCents;
    if (!Number.isSafeInteger(next)) throw new OrderError("invalid-payment");
    totals.set(row.method, next);
  }
  return [...totals.entries()].map(([method, amountCents]) => ({ method, amountCents }));
}

function readPaymentNote(value: unknown) {
  const note = text(value, 500);
  return note || null;
}

function readPriorPayments(value: unknown, allowed: boolean): PriorPayment[] {
  if (value == null) return [];
  if (!Array.isArray(value) || value.length > 20) throw new OrderError("invalid-payment");
  if (!allowed && value.length > 0) throw new OrderError("invalid-payment");
  const totals = new Map<string, PriorPayment>();
  for (const entry of value) {
    if (!entry || typeof entry !== "object") throw new OrderError("invalid-payment");
    const row = entry as Record<string, unknown>;
    const orderId = text(row.orderId, 80);
    if (!/^[A-Za-z0-9-]{36}$/.test(orderId)) throw new OrderError("invalid-balance");
    if (row.method !== "cash" && row.method !== "card" && row.method !== "etransfer") throw new OrderError("invalid-payment");
    const amountCents = row.amountCents;
    if (typeof amountCents !== "number" || !Number.isInteger(amountCents) || amountCents < 1) throw new OrderError("invalid-payment");
    const key = `${orderId}:${row.method}`;
    const current = totals.get(key);
    const next = (current?.amountCents ?? 0) + amountCents;
    if (!Number.isSafeInteger(next)) throw new OrderError("invalid-payment");
    totals.set(key, { orderId, method: row.method, amountCents: next });
  }
  return [...totals.values()];
}

function readOptionalReceipt(body: Record<string, unknown>) {
  const providedName = text(body.customerName, 120);
  if (providedName && providedName.length < 2) throw new OrderError("invalid-name");
  const customerEmail = text(body.email, 180).toLowerCase();
  if (customerEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(customerEmail)) throw new OrderError("invalid-email");
  const providedPhone = text(body.phone, 40);
  const customerPhone = providedPhone ? normalizeSalePhone(providedPhone) : "";
  if (providedPhone && !customerPhone) throw new OrderError("invalid-phone");
  return { name: providedName, email: customerEmail, phone: customerPhone || "" };
}

function readCustomer(body: Record<string, unknown>): WalkInCustomer {
  const raw = body.customer;
  if (raw == null) return { mode: "walk-in" };
  if (typeof raw !== "object") throw new OrderError("invalid-customer");
  const row = raw as Record<string, unknown>;
  if (row.mode == null || row.mode === "walk-in") return { mode: "walk-in" };
  if (row.mode === "existing") {
    const id = text(row.id, 80);
    if (!/^[A-Za-z0-9-]{36}$/.test(id)) throw new OrderError("invalid-customer");
    return { mode: "existing", id };
  }
  if (row.mode === "new") {
    const name = text(row.name, 120);
    if (name.length < 2) throw new OrderError("invalid-customer");
    const email = text(row.email, 180).toLowerCase();
    if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new OrderError("invalid-email");
    const providedPhone = text(row.phone, 40);
    const phone = providedPhone ? normalizeSalePhone(providedPhone) : "";
    if (providedPhone && !phone) throw new OrderError("invalid-phone");
    const save = row.save == null ? true : row.save === true;
    return { mode: "new", save, name, phone: phone || null, email: email || null };
  }
  throw new OrderError("invalid-customer");
}

export function readWalkInSale(input: unknown): WalkInSaleInput {
  if (!input || typeof input !== "object") throw new OrderError("unavailable");
  const body = input as Record<string, unknown>;
  const saleKey = String(body.saleKey ?? "").trim().toLowerCase();
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(saleKey)) throw new OrderError("unavailable");
  const customer = readCustomer(body);
  const linked = customer.mode === "existing" || (customer.mode === "new" && customer.save);
  const receipt = customer.mode === "new"
    ? { name: customer.name, email: customer.email ?? "", phone: customer.phone ?? "" }
    : customer.mode === "walk-in" && body.customer != null
      ? { name: "", email: "", phone: "" }
      : readOptionalReceipt(body);
  return {
    customerName: receipt.name || "Walk-in customer",
    customerEmail: receipt.email,
    customerPhone: receipt.phone,
    customer,
    saleKey,
    saleDate: readSaleDate(body.saleDate),
    lines: readLines(body.items),
    payments: readPayments(body.payments, linked),
    priorPayments: readPriorPayments(body.priorPayments, customer.mode === "existing"),
    paymentNote: readPaymentNote(body.paymentNote),
    discount: readDiscount(body.discount),
    totalOverrideCents: readTotalOverride(body.totalOverrideCents),
  };
}

export function cardPortionCents(payments: readonly WalkInPayment[]) {
  return payments.find((payment) => payment.method === "card")?.amountCents ?? 0;
}

export function assertWalkInPayments(payments: readonly WalkInPayment[], totalCents: number, allowBalance = false) {
  const sum = payments.reduce((total, payment) => total + payment.amountCents, 0);
  if (!Number.isSafeInteger(totalCents) || totalCents < 1 || sum > totalCents || (!allowBalance && sum !== totalCents)) throw new OrderError("invalid-payment");
  const cardCents = cardPortionCents(payments);
  return { cardCents, paidCents: sum, pendingCents: totalCents - sum };
}

export async function walkInBinding(sale: WalkInSaleInput, totalCents: number) {
  const lines = [...sale.lines]
    .sort((left, right) => left.id.localeCompare(right.id))
    .map((line) => `${line.id}:${line.quantity}:${line.tax ? 1 : 0}:${line.unitPriceCents}:${line.taxCents}`)
    .join(",");
  const payments = [...sale.payments]
    .sort((left, right) => left.method.localeCompare(right.method))
    .map((payment) => `${payment.method}:${payment.amountCents}`)
    .join(",");
  const discount = sale.discount.type === "percent"
    ? `percent:${sale.discount.percent}`
    : sale.discount.type === "fixed"
      ? `fixed:${sale.discount.amountCents}`
      : "none";
  const customer = sale.customer.mode === "existing"
    ? `id:${sale.customer.id}`
    : sale.customer.mode === "new"
      ? `new:${sale.customer.name}|${sale.customer.email ?? ""}|${sale.customer.phone ?? ""}|${sale.customer.save ? 1 : 0}`
      : "walk-in";
  const note = sale.paymentNote ?? "";
  const prior = [...sale.priorPayments]
    .sort((left, right) => `${left.orderId}:${left.method}`.localeCompare(`${right.orderId}:${right.method}`))
    .map((payment) => `${payment.orderId}:${payment.method}:${payment.amountCents}`)
    .join(",");
  return hashSessionToken(`walk-in|${sale.saleKey}|${sale.saleDate}|${lines}|${payments}|${discount}|${customer}|${note}|${prior}|${totalCents}|cad`);
}

function orderPaymentMethod(payments: readonly WalkInPayment[]) {
  if (payments.length === 1) {
    if (payments[0].method === "cash") return "cod" as const;
    return payments[0].method;
  }
  return "cod" as const;
}

async function priceLines(lines: WalkInLine[]) {
  const ids = lines.map((line) => line.id);
  const catalog = await getDb()
    .select({
      id: products.id,
      name: products.name,
      sku: products.sku,
      published: products.published,
      archivedAt: products.archivedAt,
      stockQuantity: products.stockQuantity,
      trackInventory: products.trackInventory,
      priceCents: products.priceCents,
      onlinePriceCents: products.onlinePriceCents,
      promotionalPriceCents: products.promotionalPriceCents,
      compareAtPriceCents: products.compareAtPriceCents,
    })
    .from(products)
    .where(inArray(products.id, ids));
  const byId = new Map(catalog.map((product) => [product.id, { ...product, basePriceCents: product.priceCents, ...productPricing(product) }]));
  const taxRate = await defaultTaxRate();
  if (!Number.isInteger(taxRate) || taxRate < 0 || taxRate > 10000) throw new OrderError("invalid-tax");
  const priced = lines.map((line) => {
    const product = byId.get(line.id);
    if (!product || product.archivedAt) throw new OrderError("unavailable-product");
    const tracked = product.trackInventory !== false;
    if (tracked && product.stockQuantity < line.quantity) throw new OrderError("insufficient-stock");
    const lineTotalCents = line.unitPriceCents * line.quantity;
    if (!Number.isSafeInteger(lineTotalCents)) throw new OrderError("invalid-price");
    return {
      ...line,
      product,
      tracked,
      unitPriceCents: line.unitPriceCents,
      lineTotalCents,
      taxCents: line.taxCents,
      taxRate: line.tax || line.taxCents > 0 ? taxRate : 0,
    };
  });
  const subtotalCents = priced.reduce((sum, line) => sum + line.lineTotalCents, 0);
  const taxCents = priced.reduce((sum, line) => sum + line.taxCents, 0);
  const totalCents = subtotalCents + taxCents;
  if (![subtotalCents, taxCents, totalCents].every(Number.isSafeInteger)) throw new OrderError("invalid-quantity");
  if (totalCents < 1) throw new OrderError("invalid-total");
  return { byId, priced, taxRate, subtotalCents, taxCents, totalCents };
}

export async function quoteWalkInSale(input: unknown) {
  if (!input || typeof input !== "object") throw new OrderError("empty-cart");
  const body = input as Record<string, unknown>;
  const lines = readLines(body.items);
  const priced = await priceLines(lines);
  const totals = applyWalkInDiscount(priced.subtotalCents, priced.taxCents, readDiscount(body.discount));
  return {
    taxRate: priced.taxRate,
    discountCents: totals.discountCents,
    subtotalCents: totals.subtotalCents,
    taxCents: totals.taxCents,
    totalCents: totals.totalCents,
    lines: priced.priced.map((line) => ({
      id: line.id,
      name: line.product.name,
      sku: line.product.sku,
      published: line.product.published,
      trackInventory: line.tracked,
      stockQuantity: line.product.stockQuantity,
      quantity: line.quantity,
      tax: line.tax,
      unitPriceCents: line.unitPriceCents,
      lineTotalCents: line.lineTotalCents,
      taxCents: line.taxCents,
    })),
  };
}

export async function searchWalkInProducts(query: string) {
  const term = text(query, 80);
  if (term.length < 1) return [];
  const pattern = likePattern(term);
  const rows = await getDb()
    .select({
      id: products.id,
      name: products.name,
      sku: products.sku,
      published: products.published,
      stockQuantity: products.stockQuantity,
      trackInventory: products.trackInventory,
      priceCents: products.priceCents,
      onlinePriceCents: products.onlinePriceCents,
      promotionalPriceCents: products.promotionalPriceCents,
      compareAtPriceCents: products.compareAtPriceCents,
    })
    .from(products)
    .where(and(
      isNull(products.archivedAt),
      sql`(${likeColumn(products.name, pattern)} OR ${likeColumn(products.sku, pattern)} OR ${likeColumn(products.slug, pattern)})`,
    ))
    .orderBy(asc(products.name))
    .limit(20);
  return rows.map((product) => {
    const price = productPricing(product);
    return {
      id: product.id,
      name: product.name,
      sku: product.sku,
      published: product.published,
      stockQuantity: product.stockQuantity,
      trackInventory: product.trackInventory !== false,
      unitPriceCents: price.priceCents,
    };
  });
}

async function allocateOrderNumber(tx: DatabaseTransaction, year: number) {
  const prefix = `TT-${year}-`;
  const [row] = await tx
    .select({ orderNumber: orders.orderNumber })
    .from(orders)
    .where(sql`${orders.orderNumber} LIKE ${`${prefix}%`}`)
    .orderBy(desc(orders.orderNumber))
    .limit(1);
  const sequence = row?.orderNumber?.startsWith(prefix) ? Number(row.orderNumber.slice(prefix.length)) : 0;
  const next = Number.isInteger(sequence) ? sequence + 1 : 1;
  return `${prefix}${String(next).padStart(6, "0")}`;
}

async function existingSale(tx: DatabaseTransaction, saleKey: string) {
  const [existing] = await tx
    .select({ id: orders.id, orderNumber: orders.orderNumber, source: orders.source })
    .from(orders)
    .where(eq(orders.checkoutKey, saleKey))
    .limit(1);
  if (!existing) return null;
  if (existing.source !== "walk-in") throw new OrderError("unavailable");
  return { orderNumber: existing.orderNumber, orderId: existing.id, reused: true as const };
}

async function linkedStoreCustomer(tx: DatabaseTransaction, sale: WalkInSaleInput) {
  if (sale.customer.mode === "walk-in") {
    return {
      storeCustomerId: null,
      customerName: sale.customerName,
      customerEmail: sale.customerEmail,
      customerPhone: sale.customerPhone,
    };
  }
  if (sale.customer.mode === "existing") {
    const [row] = await tx.select().from(storeCustomers).where(eq(storeCustomers.id, sale.customer.id)).limit(1);
    if (!row) throw new OrderError("customer-not-found");
    return { storeCustomerId: row.id, customerName: row.name, customerEmail: row.email ?? "", customerPhone: row.phone ?? "" };
  }
  if (sale.customer.mode === "new" && !sale.customer.save) {
    return {
      storeCustomerId: null,
      customerName: sale.customer.name,
      customerEmail: sale.customer.email ?? "",
      customerPhone: sale.customer.phone ?? "",
    };
  }
  const storeCustomerId = await findOrCreateStoreCustomer(tx, sale.customer);
  return {
    storeCustomerId,
    customerName: sale.customer.name,
    customerEmail: sale.customer.email ?? "",
    customerPhone: sale.customer.phone ?? "",
  };
}

export async function createWalkInSale(input: unknown, adminId: string) {
  try {
    getDb();
  } catch {
    throw new OrderError("unavailable");
  }
  const sale = readWalkInSale(input);
  const priced = await priceLines(sale.lines);
  const totals = applyTotalOverride(
    applyWalkInDiscount(priced.subtotalCents, priced.taxCents, sale.discount),
    sale.totalOverrideCents,
  );
  const allowBalance = sale.customer.mode === "existing" || (sale.customer.mode === "new" && sale.customer.save);
  const { pendingCents } = assertWalkInPayments(sale.payments, totals.totalCents, allowBalance);
  const method = orderPaymentMethod(sale.payments);
  const singleCard = sale.payments.length === 1 && sale.payments[0]?.method === "card";

  for (let attempt = 0; attempt < 3; attempt += 1) {
    try {
      return await getDb().transaction(async (tx) => {
        const existing = await existingSale(tx, sale.saleKey);
        if (existing) return existing;
        const linked = await linkedStoreCustomer(tx, sale);
        const timestamp = saleTimestamp(sale.saleDate);
        const orderNumber = await allocateOrderNumber(tx, Number(timestamp.slice(0, 4)));
        const orderId = crypto.randomUUID();

        for (const line of priced.priced) {
          const product = line.product;
          const priceGuard = [
            eq(products.id, line.id),
            isNull(products.archivedAt),
            eq(products.priceCents, product.basePriceCents),
            sql`${products.onlinePriceCents} <=> ${product.onlinePriceCents ?? null}`,
            sql`${products.promotionalPriceCents} <=> ${product.promotionalPriceCents ?? null}`,
            sql`${products.compareAtPriceCents} <=> ${product.compareAtPriceCents ?? null}`,
            eq(products.trackInventory, line.tracked),
          ];
          if (line.tracked) {
            const reserved = await tx
              .update(products)
              .set({ stockQuantity: sql`${products.stockQuantity} - ${line.quantity}`, updatedAt: timestamp })
              .where(and(...priceGuard, sql`${products.stockQuantity} >= ${line.quantity}`));
            if (affectedRows(reserved) !== 1) throw new OrderError("insufficient-stock");
            const [fresh] = await tx.select({ stockQuantity: products.stockQuantity }).from(products).where(eq(products.id, line.id)).limit(1);
            if (!fresh) throw new OrderError("insufficient-stock");
            await tx.insert(inventoryAdjustments).values({
              id: crypto.randomUUID(),
              productId: line.id,
              adminId,
              changeAmount: -line.quantity,
              quantityAfter: fresh.stockQuantity,
              reason: ORDER_DEDUCTION_REASON,
              note: orderAdjustmentNote(orderNumber),
              createdAt: timestamp,
            });
          } else {
            const [current] = await tx.select({ id: products.id }).from(products).where(and(...priceGuard)).limit(1).for("update");
            if (!current) throw new OrderError("insufficient-stock");
          }
        }

        await tx.insert(orders).values({
          id: orderId,
          orderNumber,
          customerId: null,
          customerName: linked.customerName,
          customerEmail: linked.customerEmail,
          customerPhone: linked.customerPhone,
          ...STORE_ADDRESS,
          addressLine2: null,
          source: "walk-in",
          fulfillmentStatus: "completed",
          paymentStatus: pendingCents === 0 ? "paid" : sale.payments.length === 0 ? "unpaid" : "pending",
          paymentMethod: method,
          subtotalCents: totals.subtotalCents,
          deliveryCents: 0,
          taxCents: totals.taxCents,
          totalCents: totals.totalCents,
          voucherCode: null,
          voucherPercent: totals.voucherPercent,
          voucherDiscountCents: totals.discountCents,
          customerNote: null,
          internalNote: null,
          createdAt: timestamp,
          updatedAt: timestamp,
          paymentProvider: singleCard ? "card-machine" : null,
          providerPaymentId: null,
          checkoutKey: sale.saleKey,
          paymentCurrency: "CAD",
          paymentPaidAt: pendingCents === 0 ? timestamp : null,
          storeCustomerId: linked.storeCustomerId,
        });

        for (const line of priced.priced) {
          const [image] = await tx
            .select({ imageUrl: productImages.imageUrl })
            .from(productImages)
            .where(eq(productImages.productId, line.id))
            .orderBy(desc(productImages.isPrimary), asc(productImages.sortOrder), asc(productImages.createdAt))
            .limit(1);
          await tx.insert(orderItems).values({
            id: crypto.randomUUID(),
            orderId,
            productId: line.id,
            productName: line.product.name,
            sku: line.product.sku,
            imageUrl: image?.imageUrl ?? null,
            taxRate: line.taxRate,
            taxIncluded: false,
            taxCents: line.taxCents,
            unitPriceCents: line.unitPriceCents,
            originalUnitPriceCents: line.product.originalPriceCents,
            trackInventory: line.tracked,
            quantity: line.quantity,
            lineTotalCents: line.lineTotalCents,
          });
        }

        for (const payment of sale.payments) {
          await tx.insert(orderPayments).values({
            id: crypto.randomUUID(),
            orderId,
            method: payment.method,
            amountCents: payment.amountCents,
            providerPaymentId: null,
            note: sale.paymentNote,
            createdAt: timestamp,
          });
        }

        if (sale.customer.mode === "existing") {
          for (const payment of sale.priorPayments) {
            await applyStorePayment(tx, {
              orderId: payment.orderId,
              method: payment.method,
              amountCents: payment.amountCents,
              note: sale.paymentNote,
              storeCustomerId: linked.storeCustomerId,
            });
          }
        }

        await tx.insert(orderStatusHistory).values({
          id: crypto.randomUUID(),
          orderId,
          adminId,
          status: "completed",
          note: "In-store sale",
          createdAt: timestamp,
        });
        return { orderNumber, orderId, reused: false };
      });
    } catch (error) {
      if (error instanceof OrderError) throw error;
      if (isDuplicateKey(error, "checkout_key")) {
        const existing = await getDb().transaction(async (tx) => existingSale(tx, sale.saleKey));
        if (existing) return existing;
      }
      if (attempt < 2 && (isDuplicateKey(error, "order_number") || isRetryableLock(error))) continue;
      console.error("Walk-in sale could not be saved");
      throw new OrderError("unavailable");
    }
  }
  throw new OrderError("unavailable");
}
