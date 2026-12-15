import { and, desc, eq } from "drizzle-orm";
import { getDb } from "@/db";
import { orderItems, orders } from "@/db/schema";
import type { FulfillmentStatus, PaymentMethod, PaymentStatus } from "@/lib/orders/status";

const orderColumns = {
  orderNumber: orders.orderNumber,
  createdAt: orders.createdAt,
  customerName: orders.customerName,
  customerEmail: orders.customerEmail,
  customerPhone: orders.customerPhone,
  addressLine1: orders.addressLine1,
  addressLine2: orders.addressLine2,
  city: orders.city,
  region: orders.region,
  postalCode: orders.postalCode,
  country: orders.country,
  fulfillmentStatus: orders.fulfillmentStatus,
  paymentStatus: orders.paymentStatus,
  paymentMethod: orders.paymentMethod,
  subtotalCents: orders.subtotalCents,
  deliveryCents: orders.deliveryCents,
  taxCents: orders.taxCents,
  totalCents: orders.totalCents,
  voucherCode: orders.voucherCode,
  voucherPercent: orders.voucherPercent,
  voucherDiscountCents: orders.voucherDiscountCents,
};

export type CustomerOrder = {
  orderNumber: string;
  createdAt: string;
  customerName: string;
  customerEmail: string;
  customerPhone: string;
  addressLine1: string;
  addressLine2: string | null;
  city: string;
  region: string;
  postalCode: string;
  country: string;
  fulfillmentStatus: FulfillmentStatus;
  paymentStatus: PaymentStatus;
  paymentMethod: PaymentMethod;
  subtotalCents: number;
  deliveryCents: number;
  taxCents: number;
  totalCents: number;
  voucherCode?: string | null;
  voucherPercent?: number | null;
  voucherDiscountCents?: number;
};

export type CustomerOrderItem = {
  id: string;
  productName: string;
  sku: string;
  imageUrl: string | null;
  unitPriceCents: number;
  originalUnitPriceCents?: number | null;
  voucherDiscountCents?: number;
  quantity: number;
  lineTotalCents: number;
};

function validOrderNumber(orderNumber: string) {
  return /^TT-\d{4}-\d{6}$/.test(orderNumber);
}

export async function listCustomerOrders(customerId: string, limit = 50) {
  return getDb()
    .select({
      id: orders.id,
      orderNumber: orders.orderNumber,
      createdAt: orders.createdAt,
      totalCents: orders.totalCents,
      fulfillmentStatus: orders.fulfillmentStatus,
      paymentStatus: orders.paymentStatus,
      paymentMethod: orders.paymentMethod,
    })
    .from(orders)
    .where(eq(orders.customerId, customerId))
    .orderBy(desc(orders.createdAt))
    .limit(limit);
}

export async function getCustomerOrder(customerId: string, orderNumber: string) {
  if (!validOrderNumber(orderNumber)) return null;
  const [row] = await getDb()
    .select({ id: orders.id, ...orderColumns })
    .from(orders)
    .where(and(eq(orders.customerId, customerId), eq(orders.orderNumber, orderNumber)))
    .limit(1);
  if (!row) return null;
  const { id, ...order } = row;
  const items = await getDb()
    .select({
      id: orderItems.id,
      productName: orderItems.productName,
      sku: orderItems.sku,
      imageUrl: orderItems.imageUrl,
      unitPriceCents: orderItems.unitPriceCents,
      originalUnitPriceCents: orderItems.originalUnitPriceCents,
      voucherDiscountCents: orderItems.voucherDiscountCents,
      quantity: orderItems.quantity,
      lineTotalCents: orderItems.lineTotalCents,
    })
    .from(orderItems)
    .where(eq(orderItems.orderId, id));

  return { order: order as CustomerOrder, items };
}
