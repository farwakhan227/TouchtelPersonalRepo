import { and, asc, desc, eq, inArray, isNull, sql } from "drizzle-orm";
import { getDb } from "@/db";
import { affectedRows } from "@/db/result";
import { admins, inventoryAdjustments, orderItems, orderPayments, orders, orderStatusHistory, products } from "@/db/schema";
import { replaceTorontoDate } from "@/lib/admin/calendar-date";
import { canEditOrderDetails } from "@/lib/admin/permissions";
import {
  isFulfillmentStatus,
  isPaymentStatus,
  orderAdjustmentNote,
  orderItemRemovedNote,
  ORDER_CANCELLATION_REASON,
  ORDER_DEDUCTION_REASON,
  ORDER_DELETE_REASON,
  ORDER_ITEM_DELETE_REASON,
} from "@/lib/orders/status";
import { OrderError } from "@/lib/server/orders/errors";
import { attachOrderNumberToPayment, readStripePaymentDetails } from "@/lib/server/payments/stripe";
import { stripeConfig } from "@/lib/server/payments/config";
import { cleanText, likeColumn, likePattern } from "@/lib/server/catalog/text";
import { summarizeProductNames } from "@/lib/orders/product-summary";
import { canAccessOrder } from "@/lib/server/payments/etransfer";

function readMoneyCents(value: string) {
  if (!/^\d+(\.\d{1,3})?$/.test(value)) return null;
  const [whole, fraction = ""] = value.split(".");
  const cents = Number(whole) * 1000 + Number(fraction.padEnd(3, "0").slice(0, 3));
  return Number.isSafeInteger(cents) ? cents : null;
}

async function productNamesByOrderIds(orderIds: string[]) {
  const summary = new Map<string, string>();
  if (!orderIds.length) return summary;
  const items = await getDb()
    .select({ orderId: orderItems.orderId, productName: orderItems.productName })
    .from(orderItems)
    .where(inArray(orderItems.orderId, orderIds));
  const grouped = new Map<string, string[]>();
  for (const item of items) {
    const list = grouped.get(item.orderId) ?? [];
    if (item.productName?.trim()) list.push(item.productName.trim());
    grouped.set(item.orderId, list);
  }
  for (const id of orderIds) summary.set(id, summarizeProductNames(grouped.get(id) ?? []));
  return summary;
}

export async function listOrders(input: {
  query?: string;
  fulfillment?: string;
  payment?: string;
  product?: string;
  source?: string;
  startIso?: string | null;
  endIso?: string | null;
} | string = "", fulfillment = "", payment = "") {
  const filters = typeof input === "string"
    ? { query: input, fulfillment, payment, product: "", source: "", startIso: null as string | null, endIso: null as string | null }
    : {
        query: input.query ?? "",
        fulfillment: input.fulfillment ?? "",
        payment: input.payment ?? "",
        product: input.product ?? "",
        source: input.source ?? "",
        startIso: input.startIso ?? null,
        endIso: input.endIso ?? null,
      };
  const conditions = [];
  if (filters.query) {
    const pattern = likePattern(filters.query);
    conditions.push(sql`(
      ${likeColumn(orders.orderNumber, pattern)}
      OR ${likeColumn(orders.customerName, pattern)}
      OR ${likeColumn(orders.customerEmail, pattern)}
      OR ${likeColumn(orders.customerPhone, pattern)}
      OR EXISTS (
        SELECT 1 FROM ${orderItems}
        WHERE ${orderItems.orderId} = ${orders.id}
          AND (${likeColumn(orderItems.productName, pattern)} OR ${likeColumn(orderItems.sku, pattern)})
      )
    )`);
  }
  if (filters.product.trim()) {
    const pattern = likePattern(filters.product.trim());
    conditions.push(sql`EXISTS (
      SELECT 1 FROM ${orderItems}
      WHERE ${orderItems.orderId} = ${orders.id}
        AND (${likeColumn(orderItems.productName, pattern)} OR ${likeColumn(orderItems.sku, pattern)})
    )`);
  }
  if (isFulfillmentStatus(filters.fulfillment)) conditions.push(eq(orders.fulfillmentStatus, filters.fulfillment));
  if (isPaymentStatus(filters.payment)) conditions.push(eq(orders.paymentStatus, filters.payment));
  if (filters.source === "walk-in" || filters.source === "online") conditions.push(eq(orders.source, filters.source));
  if (filters.startIso) conditions.push(sql`${orders.createdAt} >= ${filters.startIso}`);
  if (filters.endIso) conditions.push(sql`${orders.createdAt} < ${filters.endIso}`);

  const rows = await getDb()
    .select({
      id: orders.id,
      orderNumber: orders.orderNumber,
      createdAt: orders.createdAt,
      customerName: orders.customerName,
      customerEmail: orders.customerEmail,
      totalCents: orders.totalCents,
      fulfillmentStatus: orders.fulfillmentStatus,
      paymentStatus: orders.paymentStatus,
      paymentMethod: orders.paymentMethod,
      source: orders.source,
    })
    .from(orders)
    .where(conditions.length ? and(...conditions) : undefined)
    .orderBy(desc(orders.createdAt))
    .limit(200);
  const walkInIds = rows.filter((row) => row.source === "walk-in").map((row) => row.id);
  const [paymentRows, productNames] = await Promise.all([
    walkInIds.length
      ? getDb().select({ orderId: orderPayments.orderId, method: orderPayments.method }).from(orderPayments).where(inArray(orderPayments.orderId, walkInIds))
      : Promise.resolve([] as { orderId: string; method: string }[]),
    productNamesByOrderIds(rows.map((row) => row.id)),
  ]);
  const methods = new Map<string, string[]>();
  for (const payment of paymentRows) {
    const list = methods.get(payment.orderId) ?? [];
    list.push(payment.method);
    methods.set(payment.orderId, list);
  }
  return rows.map((row) => ({
    ...row,
    paymentMethods: methods.get(row.id) ?? [],
    productNames: productNames.get(row.id) ?? "—",
  }));
}

export async function getOrderTrackingStatus(orderNumber: string) {
  if (!/^TT-\d{4}-\d{6}$/.test(orderNumber)) return null;
  const [row] = await getDb()
    .select({ id: orders.id, trackingId: orders.orderNumber, status: orders.fulfillmentStatus,
      createdAt: orders.createdAt, updatedAt: orders.updatedAt, totalCents: orders.totalCents })
    .from(orders).where(eq(orders.orderNumber, orderNumber)).limit(1);
  if (!row) return null;
  const [items, history] = await Promise.all([
    getDb().select({ name: orderItems.productName }).from(orderItems).where(eq(orderItems.orderId, row.id)),
    getDb().select({ status: orderStatusHistory.status, createdAt: orderStatusHistory.createdAt })
      .from(orderStatusHistory).where(eq(orderStatusHistory.orderId, row.id)).orderBy(asc(orderStatusHistory.createdAt)),
  ]);
  const { id: _orderId, ...tracking } = row;
  return { ...tracking, items, history };
}

export async function getPublicOrder(orderNumber: string) {
  if (!/^TT-\d{4}-\d{6}$/.test(orderNumber)) return null;
  const [row] = await getDb()
    .select({
      id: orders.id,
      orderNumber: orders.orderNumber,
      customerName: orders.customerName,
      createdAt: orders.createdAt,
      fulfillmentStatus: orders.fulfillmentStatus,
      paymentStatus: orders.paymentStatus,
      paymentMethod: orders.paymentMethod,
      addressLine1: orders.addressLine1,
      addressLine2: orders.addressLine2,
      city: orders.city,
      region: orders.region,
      postalCode: orders.postalCode,
      country: orders.country,
      voucherCode: orders.voucherCode,
      voucherPercent: orders.voucherPercent,
      voucherDiscountCents: orders.voucherDiscountCents,
      subtotalCents: orders.subtotalCents,
      deliveryCents: orders.deliveryCents,
      taxCents: orders.taxCents,
      totalCents: orders.totalCents,
    })
    .from(orders)
    .where(eq(orders.orderNumber, orderNumber))
    .limit(1);
  if (!row || !(await canAccessOrder(row.id))) return null;
  const items = await getDb()
    .select({
      id: orderItems.id,
      productName: orderItems.productName,
      sku: orderItems.sku,
      imageUrl: orderItems.imageUrl,
      unitPriceCents: orderItems.unitPriceCents,
      originalUnitPriceCents: orderItems.originalUnitPriceCents,
      quantity: orderItems.quantity,
      lineTotalCents: orderItems.lineTotalCents,
      voucherDiscountCents: orderItems.voucherDiscountCents,
    })
    .from(orderItems)
    .where(eq(orderItems.orderId, row.id));
  const { id: _orderId, ...order } = row;
  return { order, items };
}

async function orderItemsFor(orderId: string) {
  return getDb()
    .select({
      id: orderItems.id,
      productId: orderItems.productId,
      productName: orderItems.productName,
      sku: orderItems.sku,
      imageUrl: orderItems.imageUrl,
      unitPriceCents: orderItems.unitPriceCents,
      quantity: orderItems.quantity,
      taxCents: orderItems.taxCents,
      trackInventory: orderItems.trackInventory,
      lineTotalCents: orderItems.lineTotalCents,
      voucherDiscountCents: orderItems.voucherDiscountCents,
    })
    .from(orderItems)
    .where(eq(orderItems.orderId, orderId));
}

export async function getAdminOrder(id: string) {
  if (!/^[A-Za-z0-9-]+$/.test(id)) return null;
  const [order] = await getDb().select().from(orders).where(eq(orders.id, id)).limit(1);
  if (!order) return null;
  const [items, history, payments] = await Promise.all([
    orderItemsFor(order.id),
    getDb()
      .select({
        id: orderStatusHistory.id,
        status: orderStatusHistory.status,
        note: orderStatusHistory.note,
        createdAt: orderStatusHistory.createdAt,
        adminName: admins.name,
      })
      .from(orderStatusHistory)
      .leftJoin(admins, eq(admins.id, orderStatusHistory.adminId))
      .where(eq(orderStatusHistory.orderId, order.id))
      .orderBy(desc(orderStatusHistory.createdAt)),
    getDb()
      .select({
        id: orderPayments.id,
        method: orderPayments.method,
        amountCents: orderPayments.amountCents,
        providerPaymentId: orderPayments.providerPaymentId,
        note: orderPayments.note,
      })
      .from(orderPayments)
      .where(eq(orderPayments.orderId, order.id))
      .orderBy(asc(orderPayments.createdAt)),
  ]);
  return { order, items, history, payments };
}

export async function updateAdminOrder(formData: FormData, adminId: string, adminRole = "staff") {
  const orderId = cleanText(formData.get("orderId"), 80);
  const redirectTo = /^[A-Za-z0-9-]+$/.test(orderId) ? `/admin/orders/${orderId}` : "/admin/orders";
  const fulfillment = cleanText(formData.get("fulfillmentStatus"), 40);
  const payment = cleanText(formData.get("paymentStatus"), 40);
  if (!isFulfillmentStatus(fulfillment) || !isPaymentStatus(payment)) throw new OrderError("invalid-status");
  const internalNote = cleanText(formData.get("internalNote"), 2000) || null;
  const editDetails = canEditOrderDetails(adminRole);

  try {
    getDb();
  } catch {
    throw new OrderError("unavailable");
  }

  const current = await getAdminOrder(orderId);
  if (!current) throw new OrderError("not-found");

  if (current.order.source === "walk-in" && payment !== current.order.paymentStatus) {
    throw new OrderError("walk-in-payment-locked");
  }
  if (current.order.paymentMethod === "card" && payment !== current.order.paymentStatus) {
    throw new OrderError("card-payment-locked");
  }
  if (current.order.paymentMethod === "etransfer" && payment !== current.order.paymentStatus) {
    throw new OrderError("etransfer-payment-locked");
  }

  let customerName = current.order.customerName;
  let customerEmail = current.order.customerEmail;
  let customerPhone = current.order.customerPhone;
  let createdAt = current.order.createdAt;
  let totalCents = current.order.totalCents;
  let subtotalCents = current.order.subtotalCents;
  let taxCents = current.order.taxCents;
  if (editDetails && formData.has("customerName")) {
    customerName = cleanText(formData.get("customerName"), 120) || "Walk-in customer";
    customerEmail = cleanText(formData.get("customerEmail"), 180).toLowerCase();
    customerPhone = cleanText(formData.get("customerPhone"), 40);
    if (customerEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(customerEmail)) throw new OrderError("invalid-email");
    if (formData.has("orderDate")) {
      const next = replaceTorontoDate(current.order.createdAt, cleanText(formData.get("orderDate"), 10));
      if (!next) throw new OrderError("invalid-sale-date");
      createdAt = next;
    }
    if (current.order.source === "walk-in" && formData.has("total")) {
      const nextTotal = readMoneyCents(cleanText(formData.get("total"), 20));
      if (nextTotal == null || nextTotal < 1) throw new OrderError("invalid-total");
      totalCents = nextTotal;
      if (formData.has("subtotal")) {
        const nextSubtotal = readMoneyCents(cleanText(formData.get("subtotal"), 20));
        if (nextSubtotal == null || nextSubtotal < 0) throw new OrderError("invalid-total");
        subtotalCents = nextSubtotal;
      }
      if (formData.has("tax")) {
        const nextTax = readMoneyCents(cleanText(formData.get("tax"), 20));
        if (nextTax == null || nextTax < 0) throw new OrderError("invalid-total");
        taxCents = nextTax;
      }
    }
  }

  const timestamp = new Date().toISOString();
  const quantities = new Map<string, number>();
  for (const item of current.items) {
    if (!item.productId || item.trackInventory === false) continue;
    quantities.set(item.productId, (quantities.get(item.productId) ?? 0) + item.quantity);
  }

  try {
    await getDb().transaction(async (tx) => {
      const [locked] = await tx
        .select({ id: orders.id, orderNumber: orders.orderNumber, fulfillmentStatus: orders.fulfillmentStatus })
        .from(orders)
        .where(eq(orders.id, orderId))
        .limit(1)
        .for("update");
      if (!locked) throw new OrderError("not-found");

      const enteringCancelled = fulfillment === "cancelled" && locked.fulfillmentStatus !== "cancelled";
      const leavingCancelled = locked.fulfillmentStatus === "cancelled" && fulfillment !== "cancelled";
      if (enteringCancelled) {
        for (const [productId, quantity] of quantities) {
          const updated = await tx
            .update(products)
            .set({ stockQuantity: sql`${products.stockQuantity} + ${quantity}`, updatedAt: timestamp })
            .where(eq(products.id, productId));
          if (affectedRows(updated) !== 1) throw new OrderError("invalid-status");
          const [fresh] = await tx.select({ stockQuantity: products.stockQuantity }).from(products).where(eq(products.id, productId)).limit(1);
          if (!fresh) throw new OrderError("invalid-status");
          await tx.insert(inventoryAdjustments).values({
            id: crypto.randomUUID(),
            productId,
            adminId,
            changeAmount: quantity,
            quantityAfter: fresh.stockQuantity,
            reason: ORDER_CANCELLATION_REASON,
            note: orderAdjustmentNote(locked.orderNumber),
            createdAt: timestamp,
          });
        }
      }
      if (leavingCancelled) {
        for (const [productId, quantity] of quantities) {
          const updated = await tx
            .update(products)
            .set({ stockQuantity: sql`${products.stockQuantity} - ${quantity}`, updatedAt: timestamp })
            .where(and(eq(products.id, productId), isNull(products.archivedAt), sql`${products.stockQuantity} >= ${quantity}`));
          if (affectedRows(updated) !== 1) throw new OrderError("insufficient-stock");
          const [fresh] = await tx.select({ stockQuantity: products.stockQuantity }).from(products).where(eq(products.id, productId)).limit(1);
          if (!fresh) throw new OrderError("insufficient-stock");
          await tx.insert(inventoryAdjustments).values({
            id: crypto.randomUUID(),
            productId,
            adminId,
            changeAmount: -quantity,
            quantityAfter: fresh.stockQuantity,
            reason: ORDER_DEDUCTION_REASON,
            note: orderAdjustmentNote(locked.orderNumber),
            createdAt: timestamp,
          });
        }
      }

      await tx
        .update(orders)
        .set({
          fulfillmentStatus: fulfillment,
          paymentStatus: payment,
          internalNote,
          customerName,
          customerEmail,
          customerPhone,
          createdAt,
          subtotalCents,
          taxCents,
          totalCents,
          updatedAt: timestamp,
          ...(payment === "paid" ? { paymentPaidAt: sql`COALESCE(${orders.paymentPaidAt}, ${timestamp})` } : {}),
        })
        .where(eq(orders.id, orderId));
      if (locked.fulfillmentStatus !== fulfillment) {
        await tx.insert(orderStatusHistory).values({
          id: crypto.randomUUID(),
          orderId,
          adminId,
          status: fulfillment,
          note: null,
          createdAt: timestamp,
        });
      }
    });
  } catch (error) {
    if (error instanceof OrderError) throw error;
    console.error("Order update failed");
    throw new OrderError("unavailable");
  }
  return redirectTo;
}

function recalculateOrderMoneyAfterItemDelete(
  order: {
    source: string;
    deliveryCents: number;
    voucherPercent: number | null;
    voucherDiscountCents: number;
  },
  remaining: Array<{ lineTotalCents: number; taxCents: number; voucherDiscountCents: number }>,
  deleted: { lineTotalCents: number },
) {
  const deliveryCents = order.deliveryCents;
  const lineSubtotal = remaining.reduce((sum, item) => sum + item.lineTotalCents, 0);
  const lineTax = remaining.reduce((sum, item) => sum + item.taxCents, 0);
  const lineVoucher = remaining.reduce((sum, item) => sum + item.voucherDiscountCents, 0);

  // Walk-in discounts live on the order; line totals are pre-discount.
  if (order.source === "walk-in" && (order.voucherPercent || order.voucherDiscountCents > 0)) {
    let discountCents = 0;
    if (order.voucherPercent) {
      discountCents = Number((BigInt(lineSubtotal) * BigInt(order.voucherPercent)) / BigInt(100));
    } else {
      const previousGross = lineSubtotal + deleted.lineTotalCents;
      discountCents =
        previousGross === 0
          ? 0
          : Number((BigInt(order.voucherDiscountCents) * BigInt(lineSubtotal)) / BigInt(previousGross));
    }
    if (discountCents > lineSubtotal) discountCents = lineSubtotal;
    const netSubtotal = lineSubtotal - discountCents;
    const netTax =
      lineSubtotal === 0 ? 0 : Number((BigInt(lineTax) * BigInt(netSubtotal)) / BigInt(lineSubtotal));
    return {
      subtotalCents: netSubtotal,
      taxCents: netTax,
      totalCents: netSubtotal + deliveryCents + netTax,
      voucherDiscountCents: discountCents,
    };
  }

  // Online / no order-level discount: line totals already reflect voucher shares.
  return {
    subtotalCents: lineSubtotal,
    taxCents: lineTax,
    totalCents: lineSubtotal + deliveryCents + lineTax,
    voucherDiscountCents: lineVoucher,
  };
}

/** Remove one order line when at least two remain. Restores stock and writes status history. */
export async function deleteAdminOrderItem(
  orderId: string,
  itemId: string,
  adminId: string,
  adminRole: string,
) {
  if (!canEditOrderDetails(adminRole)) throw new OrderError("forbidden");
  if (!/^[A-Za-z0-9-]+$/.test(orderId) || !/^[A-Za-z0-9-]+$/.test(itemId)) throw new OrderError("not-found");

  try {
    getDb();
  } catch {
    throw new OrderError("unavailable");
  }

  const current = await getAdminOrder(orderId);
  if (!current) throw new OrderError("not-found");
  if (current.order.fulfillmentStatus === "cancelled") throw new OrderError("invalid-status");
  if (current.items.length < 2) throw new OrderError("last-item");

  const item = current.items.find((row) => row.id === itemId);
  if (!item) throw new OrderError("not-found");

  const remaining = current.items.filter((row) => row.id !== itemId);
  const money = recalculateOrderMoneyAfterItemDelete(current.order, remaining, item);
  const timestamp = new Date().toISOString();
  const historyNote = orderItemRemovedNote(item.productName, item.sku, item.quantity);

  try {
    await getDb().transaction(async (tx) => {
      const [locked] = await tx
        .select({
          id: orders.id,
          orderNumber: orders.orderNumber,
          fulfillmentStatus: orders.fulfillmentStatus,
        })
        .from(orders)
        .where(eq(orders.id, orderId))
        .limit(1)
        .for("update");
      if (!locked) throw new OrderError("not-found");
      if (locked.fulfillmentStatus === "cancelled") throw new OrderError("invalid-status");

      const [lockedItem] = await tx
        .select({
          id: orderItems.id,
          productId: orderItems.productId,
          quantity: orderItems.quantity,
          trackInventory: orderItems.trackInventory,
        })
        .from(orderItems)
        .where(and(eq(orderItems.id, itemId), eq(orderItems.orderId, orderId)))
        .limit(1)
        .for("update");
      if (!lockedItem) throw new OrderError("not-found");

      const [{ itemCount }] = await tx
        .select({ itemCount: sql<number>`count(*)` })
        .from(orderItems)
        .where(eq(orderItems.orderId, orderId));
      if (Number(itemCount) < 2) throw new OrderError("last-item");

      if (lockedItem.productId && lockedItem.trackInventory !== false) {
        const updated = await tx
          .update(products)
          .set({
            stockQuantity: sql`${products.stockQuantity} + ${lockedItem.quantity}`,
            updatedAt: timestamp,
          })
          .where(eq(products.id, lockedItem.productId));
        if (affectedRows(updated) !== 1) throw new OrderError("unavailable");
        const [fresh] = await tx
          .select({ stockQuantity: products.stockQuantity })
          .from(products)
          .where(eq(products.id, lockedItem.productId))
          .limit(1);
        if (!fresh) throw new OrderError("unavailable");
        await tx.insert(inventoryAdjustments).values({
          id: crypto.randomUUID(),
          productId: lockedItem.productId,
          adminId,
          changeAmount: lockedItem.quantity,
          quantityAfter: fresh.stockQuantity,
          reason: ORDER_ITEM_DELETE_REASON,
          note: orderAdjustmentNote(locked.orderNumber),
          createdAt: timestamp,
        });
      }

      await tx.delete(orderItems).where(and(eq(orderItems.id, itemId), eq(orderItems.orderId, orderId)));

      await tx
        .update(orders)
        .set({
          subtotalCents: money.subtotalCents,
          taxCents: money.taxCents,
          totalCents: money.totalCents,
          voucherDiscountCents: money.voucherDiscountCents,
          updatedAt: timestamp,
        })
        .where(eq(orders.id, orderId));

      await tx.insert(orderStatusHistory).values({
        id: crypto.randomUUID(),
        orderId,
        adminId,
        status: locked.fulfillmentStatus,
        note: historyNote,
        createdAt: timestamp,
      });
    });
  } catch (error) {
    if (error instanceof OrderError) throw error;
    console.error("Order item delete failed");
    throw new OrderError("unavailable");
  }

  return `/admin/orders/${orderId}`;
}

/** Permanently delete a walk-in sale and restore tracked inventory. Admin/owner only. */
export async function deleteAdminWalkInSale(orderId: string, adminId: string, adminRole: string) {
  if (!canEditOrderDetails(adminRole)) throw new OrderError("forbidden");
  const current = await getAdminOrder(orderId);
  if (!current) throw new OrderError("not-found");
  if (current.order.source !== "walk-in") throw new OrderError("invalid-status");
  if (current.order.fulfillmentStatus === "cancelled") {
    // Already restocked on cancel — just remove the record.
  }
  const timestamp = new Date().toISOString();
  const quantities = new Map<string, number>();
  for (const item of current.items) {
    if (!item.productId || item.trackInventory === false) continue;
    quantities.set(item.productId, (quantities.get(item.productId) ?? 0) + item.quantity);
  }
  await getDb().transaction(async (tx) => {
    const [locked] = await tx
      .select({ id: orders.id, orderNumber: orders.orderNumber, fulfillmentStatus: orders.fulfillmentStatus })
      .from(orders)
      .where(eq(orders.id, orderId))
      .limit(1)
      .for("update");
    if (!locked) throw new OrderError("not-found");
    if (locked.fulfillmentStatus !== "cancelled") {
      for (const [productId, quantity] of quantities) {
        const updated = await tx
          .update(products)
          .set({ stockQuantity: sql`${products.stockQuantity} + ${quantity}`, updatedAt: timestamp })
          .where(eq(products.id, productId));
        if (affectedRows(updated) !== 1) throw new OrderError("unavailable");
        const [fresh] = await tx.select({ stockQuantity: products.stockQuantity }).from(products).where(eq(products.id, productId)).limit(1);
        if (!fresh) throw new OrderError("unavailable");
        await tx.insert(inventoryAdjustments).values({
          id: crypto.randomUUID(),
          productId,
          adminId,
          changeAmount: quantity,
          quantityAfter: fresh.stockQuantity,
          reason: ORDER_DELETE_REASON,
          note: orderAdjustmentNote(locked.orderNumber),
          createdAt: timestamp,
        });
      }
    }
    await tx.delete(orders).where(eq(orders.id, orderId));
  });
  return "/admin/orders";
}

export async function verifyAdminCardPayment(orderId: string) {
  if (!/^[A-Za-z0-9-]+$/.test(orderId)) throw new OrderError("not-found");
  const current = await getAdminOrder(orderId);
  if (!current) throw new OrderError("not-found");
  if (current.order.paymentMethod !== "card" || !current.order.providerPaymentId) throw new OrderError("stripe-missing");
  if (!stripeConfig()) throw new OrderError("stripe-unavailable");
  const details = await readStripePaymentDetails(current.order.providerPaymentId);
  if (!details) throw new OrderError("stripe-not-found");
  const matches = details.amount === current.order.totalCents && details.currency === "cad" && current.order.paymentCurrency.toLowerCase() === "cad";
  if (!matches) throw new OrderError("stripe-mismatch");
  try {
    getDb();
  } catch {
    throw new OrderError("unavailable");
  }
  const knownStatuses = new Set(["succeeded", "processing", "canceled", "requires_payment_method", "requires_action", "requires_confirmation", "requires_capture"]);
  const stripeStatus = knownStatuses.has(details.status) ? details.status : null;
  const paidAt = details.status === "succeeded" ? details.createdAt : null;
  const verifiedAt = new Date().toISOString();
  await getDb().transaction(async (tx) => {
    const updated = await tx
      .update(orders)
      .set({
        stripeStatus,
        cardBrand: details.cardBrand,
        cardLast4: details.cardLast4,
        paymentVerifiedAt: verifiedAt,
        paymentPaidAt: sql`COALESCE(${orders.paymentPaidAt}, ${paidAt})`,
      })
      .where(and(eq(orders.id, orderId), eq(orders.paymentMethod, "card")));
    if (affectedRows(updated) !== 1) throw new OrderError("unavailable");
  });
  await attachOrderNumberToPayment(current.order.providerPaymentId, current.order.orderNumber);
  return details.status;
}

export async function countOrders() {
  const [row] = await getDb()
    .select({
      orders: sql<number>`count(*)`,
      pendingOrders: sql<number>`coalesce(sum(case when ${orders.fulfillmentStatus} = 'pending' then 1 else 0 end), 0)`,
    })
    .from(orders);
  return {
    orders: Number(row?.orders ?? 0),
    pendingOrders: Number(row?.pendingOrders ?? 0),
  };
}

export async function recentOrders() {
  return getDb()
    .select({
      id: orders.id,
      reference: orders.orderNumber,
      customerName: orders.customerName,
      status: orders.fulfillmentStatus,
    })
    .from(orders)
    .orderBy(desc(orders.createdAt))
    .limit(5);
}
