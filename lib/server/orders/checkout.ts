import { findVoucher, normalizeVoucherCode } from '@/lib/server/vouchers';
import { voucherPricing } from '@/lib/vouchers/pricing';
import { productPricing } from "@/lib/catalog/pricing";
import { and, asc, desc, eq, inArray, isNull, sql } from "drizzle-orm";
import { getDb, type DatabaseTransaction } from "@/db";
import { affectedRows, isDuplicateKey, isRetryableLock } from "@/db/result";
import { inventoryAdjustments, orderItems, orderStatusHistory, orders, productImages, products } from "@/db/schema";
import { orderAdjustmentNote, ORDER_DEDUCTION_REASON } from "@/lib/orders/status";
import { OrderError } from "@/lib/server/orders/errors";
import { etransferConfig } from "@/lib/server/payments/config";
import { quoteOrderCharges } from "@/lib/server/orders/pricing";
import { deliverySettings } from '@/lib/server/catalog/settings';
import { hashSessionToken } from "@/lib/server/session";
import { normalizeCanadianCountry, normalizeCanadianPhone, normalizeCanadianPostalCode, normalizeCanadianProvince } from "@/lib/address/canada";

const MAX_LINES = 20;
const MAX_QUANTITY = 99;

type CheckoutLine = { id: string; quantity: number };

type CheckoutInput = {
  customerName: string;
  customerEmail: string;
  customerPhone: string;
  addressLine1: string;
  addressLine2: string | null;
  city: string;
  region: string;
  postalCode: string;
  country: string;
  customerNote: string | null;
  paymentMethod: "cod" | "etransfer" | "card";
  checkoutKey: string | null;
  lines: CheckoutLine[];
  voucherCode: string | null;
  shipping: boolean;
};

function text(value: unknown, max: number) {
  return String(value ?? "").replace(/\s+/g, " ").trim().slice(0, max);
}

function requireText(value: unknown, max: number, minimum: number, code: string) {
  const cleaned = text(value, max);
  if (cleaned.length < minimum || cleaned.length > max) throw new OrderError(code);
  return cleaned;
}

export function readCheckout(input: unknown): CheckoutInput {
  if (!input || typeof input !== "object") throw new OrderError("unavailable");
  const body = input as Record<string, unknown>;
  if (body.paymentMethod !== "cod" && body.paymentMethod !== "etransfer" && body.paymentMethod !== "card") {
    throw new OrderError("invalid-payment");
  }
  const paymentMethod = body.paymentMethod;
  const checkoutKey = paymentMethod === "card" ? null : requireCheckoutKey(body.checkoutKey);

  const customerName = requireText(body.customerName, 120, 2, "invalid-name");
  const customerEmail = text(body.email, 180).toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(customerEmail)) throw new OrderError("invalid-email");
  const customerPhone = normalizeCanadianPhone(text(body.phone, 40));
  if (!customerPhone) throw new OrderError("invalid-phone");
  const addressLine1 = requireText(body.addressLine1, 200, 4, "invalid-address");
  const addressLine2 = text(body.addressLine2, 120) || null;
  const city = requireText(body.city, 80, 2, "invalid-city");
  if (!/[A-Za-z]/.test(city)) throw new OrderError("invalid-city");
  const region = normalizeCanadianProvince(text(body.region, 80));
  if (!region) throw new OrderError("invalid-region");
  const postalCode = normalizeCanadianPostalCode(text(body.postalCode, 20));
  if (!postalCode) throw new OrderError("invalid-postal");
  const country = normalizeCanadianCountry(text(body.country, 80));
  if (!country) throw new OrderError("invalid-country");
  const customerNote = text(body.customerNote, 1000) || null;

  const lines = readCheckoutLines(body.items);
  const voucherCode = body.voucherCode == null || body.voucherCode === '' ? null : normalizeVoucherCode(body.voucherCode);
  const shipping = body.fulfillment === 'shipping' || (body.fulfillment !== 'pickup' && (paymentMethod !== 'cod' || customerNote?.startsWith('[Fulfillment: Shipping]') === true));
  return { customerName, customerEmail, customerPhone, addressLine1, addressLine2, city, region, postalCode, country, customerNote, paymentMethod, checkoutKey, lines, voucherCode, shipping };
}

function readCheckoutLines(items: unknown): CheckoutLine[] {
  if (!Array.isArray(items) || items.length === 0) throw new OrderError("empty-cart");
  if (items.length > MAX_LINES) throw new OrderError("invalid-quantity");

  const quantities = new Map<string, number>();
  for (const entry of items) {
    if (!entry || typeof entry !== "object") throw new OrderError("invalid-quantity");
    const row = entry as Record<string, unknown>;
    const id = text(row.id, 80);
    if (!/^[A-Za-z0-9-]+$/.test(id)) throw new OrderError("invalid-quantity");
    const quantity = row.quantity;
    if (typeof quantity !== "number" || !Number.isInteger(quantity) || quantity < 1 || quantity > MAX_QUANTITY) {
      throw new OrderError("invalid-quantity");
    }
    quantities.set(id, (quantities.get(id) ?? 0) + quantity);
  }

  const lines = [...quantities.entries()].map(([id, quantity]) => ({ id, quantity }));
  if (lines.some((line) => line.quantity > MAX_QUANTITY)) throw new OrderError("invalid-quantity");
  return lines;
}

function requireCheckoutKey(value: unknown) {
  const key = String(value ?? "").trim().toLowerCase();
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(key)) throw new OrderError("unavailable");
  return key;
}

async function orderNumberForCheckoutKey(checkoutKey: string | null) {
  if (!checkoutKey) return null;
  const [existing] = await getDb()
    .select({ orderNumber: orders.orderNumber })
    .from(orders)
    .where(eq(orders.checkoutKey, checkoutKey))
    .limit(1);
  return existing?.orderNumber ?? null;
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

export type ConfirmedCardPayment = {
  method: "card";
  status: "paid";
  provider: "stripe";
  providerPaymentId: string;
  expectedTotalCents?: number;
  expectedBinding?: string;
};

function paymentForCheckout(method: CheckoutInput["paymentMethod"], confirmedCard?: ConfirmedCardPayment) {
  if (confirmedCard) return confirmedCard;
  if (method === "card") throw new OrderError("card-unconfirmed");
  if (method === "etransfer") {
    if (!etransferConfig()) throw new OrderError("etransfer-unavailable");
    return { method: "etransfer" as const, status: "pending" as const, provider: null, providerPaymentId: null };
  }
  if (method === "cod") return { method: "cod" as const, status: "unpaid" as const, provider: null, providerPaymentId: null };
  throw new OrderError("invalid-payment");
}

export async function loadCheckout(input: unknown) {
  const checkout = readCheckout(input);
  return { checkout, ...await priceCart(checkout.lines, checkout.voucherCode, checkout.shipping) };
}

export async function quoteVoucherCheckout(input: unknown) {
  if (!input || typeof input !== 'object') throw new OrderError('empty-cart');
  const body = input as Record<string, unknown>;
  const lines = readCheckoutLines(body.items);
  const code = body.voucherCode == null || body.voucherCode === '' ? null : normalizeVoucherCode(body.voucherCode);
  const priced = await priceCart(lines, code, body.fulfillment === 'shipping');
  return { voucher: priced.voucher ? { code: priced.voucher.code, percent: priced.voucher.percent, endsAt: priced.voucher.endsAt, applicability: priced.voucher.applicability } : null, discountCents: priced.voucherTotals.discountCents, eligibleSubtotalCents: priced.voucherTotals.eligibleSubtotalCents, subtotalCents: priced.subtotalCents, ...priced.charges };
}

async function priceCart(lines: CheckoutLine[], voucherCode: string | null, shipping: boolean) {
  const ids = lines.map((line) => line.id);
  const catalog = await getDb()
    .select({
      id: products.id,
      published: products.published,
      archivedAt: products.archivedAt,
      stockQuantity: products.stockQuantity,
      trackInventory: products.trackInventory,
      priceCents: products.priceCents,
      onlinePriceCents: products.onlinePriceCents,
      promotionalPriceCents: products.promotionalPriceCents,
      compareAtPriceCents: products.compareAtPriceCents,
      taxRate: products.taxRate,
      taxIncluded: products.taxIncluded,
    })
    .from(products)
    .where(inArray(products.id, ids));

  const byId = new Map(catalog.map((product) => [product.id, { ...product, basePriceCents: product.priceCents, ...productPricing(product) }]));
  let subtotalCents = 0;
  for (const line of lines) {
    const product = byId.get(line.id);
    if (!product || !product.published || product.archivedAt) throw new OrderError("unavailable-product");
    if (product.trackInventory !== false && product.stockQuantity < line.quantity) throw new OrderError("insufficient-stock");
    const lineTotal = product.priceCents * line.quantity;
    if (!Number.isSafeInteger(lineTotal)) throw new OrderError("invalid-quantity");
    subtotalCents += lineTotal;
  }
  if (!Number.isSafeInteger(subtotalCents)) throw new OrderError("invalid-quantity");
  const voucher = voucherCode ? await findVoucher(voucherCode) : null;
  let voucherTotals;
  try { voucherTotals = voucherPricing(lines.map(line => ({ ...byId.get(line.id)!, quantity: line.quantity })), voucher); }
  catch (error) { throw new OrderError(error instanceof Error ? error.message : 'unavailable'); }
  return { byId, voucher, voucherTotals, subtotalCents: voucherTotals.subtotalCents, charges: quoteOrderCharges(voucherTotals.subtotalCents, voucherTotals.taxCents, shipping, await deliverySettings()) };
}

export async function checkoutBinding(lines: CheckoutLine[], totalCents: number, voucherCode: string | null = null) {
  const canonical = [...lines]
    .sort((left, right) => left.id.localeCompare(right.id))
    .map((line) => `${line.id}:${line.quantity}`)
    .join(",")
    .concat(`|${totalCents}|cad`);
  return hashSessionToken(canonical + (voucherCode ? `|voucher:${voucherCode}` : ""));
}

export type PlacedOrder = { orderNumber: string; reused: boolean };

export async function createOrder(input: unknown, customerId: string | null = null, confirmedCard?: ConfirmedCardPayment, expectedEtransferTotal?: number): Promise<PlacedOrder> {
  try {
    getDb();
  } catch {
    throw new OrderError("unavailable");
  }
  const parsed = readCheckout(input);
  const existingNumber = await orderNumberForCheckoutKey(parsed.checkoutKey);
  if (existingNumber) return { orderNumber: existingNumber, reused: true };
  const { checkout, byId, subtotalCents, charges, voucher, voucherTotals } = await loadCheckout(input);
  if (expectedEtransferTotal != null && expectedEtransferTotal !== charges.totalCents) throw new OrderError('etransfer-amount', charges.totalCents);
  if (confirmedCard?.expectedTotalCents != null && confirmedCard.expectedTotalCents !== charges.totalCents) throw new OrderError('voucher-changed');
  if (confirmedCard?.expectedBinding && confirmedCard.expectedBinding !== await checkoutBinding(checkout.lines, charges.totalCents, checkout.voucherCode)) throw new OrderError('voucher-changed');
  const payment = paymentForCheckout(checkout.paymentMethod, confirmedCard);
  if (payment.providerPaymentId) {
    const [existing] = await getDb()
      .select({ orderNumber: orders.orderNumber })
      .from(orders)
      .where(eq(orders.providerPaymentId, payment.providerPaymentId))
      .limit(1);
    if (existing) return { orderNumber: existing.orderNumber, reused: true };
  }

  for (let attempt = 0; attempt < 3; attempt += 1) {
    try {
      return await getDb().transaction(async (tx) => {
        if (voucher) {
          const current = await findVoucher(voucher.code, tx, true);
          if (current.id !== voucher.id || current.updatedAt !== voucher.updatedAt || current.percent !== voucher.percent || current.applicability !== voucher.applicability || current.startsAt !== voucher.startsAt || current.endsAt !== voucher.endsAt) throw new OrderError('voucher-changed');
        }
        const timestamp = new Date().toISOString();
        const orderNumber = await allocateOrderNumber(tx, Number(timestamp.slice(0, 4)));
        const orderId = crypto.randomUUID();

        for (const line of checkout.lines) {
          const priceCents = byId.get(line.id)!.priceCents;
          const tracked = byId.get(line.id)!.trackInventory !== false;
          const priceGuard = [
            eq(products.id, line.id),
            eq(products.published, true),
            isNull(products.archivedAt),
            eq(products.priceCents, byId.get(line.id)!.basePriceCents),
            sql`${products.onlinePriceCents} <=> ${byId.get(line.id)!.onlinePriceCents ?? null}`,
            sql`${products.promotionalPriceCents} <=> ${byId.get(line.id)!.promotionalPriceCents ?? null}`,
            sql`${products.compareAtPriceCents} <=> ${byId.get(line.id)!.compareAtPriceCents ?? null}`,
            eq(products.taxRate, byId.get(line.id)!.taxRate),
            eq(products.taxIncluded, byId.get(line.id)!.taxIncluded),
          ];
          if (tracked) {
            const reserved = await tx
              .update(products)
              .set({
                stockQuantity: sql`${products.stockQuantity} - ${line.quantity}`,
                updatedAt: timestamp,
              })
              .where(and(...priceGuard, sql`${products.stockQuantity} >= ${line.quantity}`));
            if (affectedRows(reserved) !== 1) throw new OrderError("insufficient-stock");
            const [fresh] = await tx
              .select({ stockQuantity: products.stockQuantity })
              .from(products)
              .where(eq(products.id, line.id))
              .limit(1);
            if (!fresh) throw new OrderError("insufficient-stock");
            await tx.insert(inventoryAdjustments).values({
              id: crypto.randomUUID(),
              productId: line.id,
              adminId: null,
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
          customerId,
          customerName: checkout.customerName,
          customerEmail: checkout.customerEmail,
          customerPhone: checkout.customerPhone,
          addressLine1: checkout.addressLine1,
          addressLine2: checkout.addressLine2,
          city: checkout.city,
          region: checkout.region,
          postalCode: checkout.postalCode,
          country: checkout.country,
          source: "online",
          fulfillmentStatus: "pending",
          paymentStatus: payment.status,
          paymentMethod: payment.method,
          subtotalCents,
          deliveryCents: charges.deliveryCents,
          taxCents: charges.taxCents,
          totalCents: charges.totalCents,
          voucherCode: voucher?.code ?? null,
          voucherPercent: voucher?.percent ?? null,
          voucherDiscountCents: voucherTotals.discountCents,
          customerNote: checkout.customerNote,
          internalNote: null,
          createdAt: timestamp,
          updatedAt: timestamp,
          paymentProvider: payment.provider,
          providerPaymentId: payment.providerPaymentId,
          checkoutKey: checkout.checkoutKey,
          paymentCurrency: "CAD",
          paymentPaidAt: payment.status === "paid" ? timestamp : null,
        });

        for (const line of checkout.lines) {
          const priceCents = byId.get(line.id)!.priceCents;
          const [product] = await tx
            .select({ id: products.id, name: products.name, sku: products.sku })
            .from(products)
            .where(and(eq(products.id, line.id), eq(products.published, true), isNull(products.archivedAt), eq(products.priceCents, byId.get(line.id)!.basePriceCents)))
            .limit(1);
          if (!product) throw new OrderError("insufficient-stock");
          const [image] = await tx
            .select({ imageUrl: productImages.imageUrl })
            .from(productImages)
            .where(eq(productImages.productId, line.id))
            .orderBy(desc(productImages.isPrimary), asc(productImages.sortOrder), asc(productImages.createdAt))
            .limit(1);
          await tx.insert(orderItems).values({
            id: crypto.randomUUID(),
            orderId,
            productId: product.id,
            productName: product.name,
            sku: product.sku,
            imageUrl: image?.imageUrl ?? null,
            taxRate: byId.get(line.id)!.taxRate,
            taxIncluded: byId.get(line.id)!.taxIncluded,
            taxCents: voucherTotals.lines.find(item => item.id === line.id)!.taxCents,
            unitPriceCents: priceCents,
            originalUnitPriceCents: byId.get(line.id)!.originalPriceCents,
            trackInventory: byId.get(line.id)!.trackInventory !== false,
            quantity: line.quantity,
            lineTotalCents: voucherTotals.lines.find(item => item.id === line.id)!.lineTotalCents,
            voucherDiscountCents: voucherTotals.lines.find(item => item.id === line.id)!.voucherDiscountCents,
          });
        }

        await tx.insert(orderStatusHistory).values({
          id: crypto.randomUUID(),
          orderId,
          adminId: null,
          status: "pending",
          note: null,
          createdAt: timestamp,
        });
        return { orderNumber, reused: false };
      });
    } catch (error) {
      if (error instanceof OrderError) throw error;
      if (payment.providerPaymentId && isDuplicateKey(error, "provider_payment_id")) {
        const [existing] = await getDb()
          .select({ orderNumber: orders.orderNumber })
          .from(orders)
          .where(eq(orders.providerPaymentId, payment.providerPaymentId))
          .limit(1);
        if (existing) return { orderNumber: existing.orderNumber, reused: true };
      }
      if (checkout.checkoutKey && isDuplicateKey(error)) {
        const existing = await orderNumberForCheckoutKey(checkout.checkoutKey);
        if (existing) return { orderNumber: existing, reused: true };
      }
      if (attempt < 2 && (isDuplicateKey(error, "order_number") || isRetryableLock(error))) continue;
      console.error("Order creation failed");
      throw new OrderError("unavailable");
    }
  }

  throw new OrderError("unavailable");
}
