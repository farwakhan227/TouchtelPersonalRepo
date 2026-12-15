export const fulfillmentStatuses = ["pending", "confirmed", "processing", "ready", "shipped", "completed", "cancelled"] as const;
export type FulfillmentStatus = (typeof fulfillmentStatuses)[number];

export const paymentStatuses = ["unpaid", "pending", "paid", "refunded", "failed"] as const;
export type PaymentStatus = (typeof paymentStatuses)[number];

export const paymentMethods = ["cod", "card", "etransfer"] as const;
export type PaymentMethod = (typeof paymentMethods)[number];

export const fulfillmentStatusLabels: Record<FulfillmentStatus, string> = {
  pending: "Pending",
  confirmed: "Confirmed",
  processing: "Processing",
  ready: "Ready",
  shipped: "Shipped",
  completed: "Completed",
  cancelled: "Cancelled",
};

export const paymentStatusLabels: Record<PaymentStatus, string> = {
  unpaid: "Unpaid",
  pending: "Pending",
  paid: "Paid",
  refunded: "Refunded",
  failed: "Failed",
};

export const paymentMethodLabels: Record<PaymentMethod, string> = {
  cod: "Cash on Pickup",
  card: "Card",
  etransfer: "E-Transfer",
};

export const walkInPaymentLabels = {
  cash: "Cash",
  card: "Card machine",
  etransfer: "E-Transfer",
} as const;

const walkInPaymentOrder = ["cash", "card", "etransfer"] as const;

export function walkInPaymentSummary(methods: readonly string[]) {
  const present = new Set(methods);
  return walkInPaymentOrder.filter((method) => present.has(method)).map((method) => walkInPaymentLabels[method]).join(" + ");
}

export function isFulfillmentStatus(value: string): value is FulfillmentStatus {
  return fulfillmentStatuses.includes(value as FulfillmentStatus);
}

export function isPaymentStatus(value: string): value is PaymentStatus {
  return paymentStatuses.includes(value as PaymentStatus);
}

export const ORDER_DEDUCTION_REASON = "Order";
export const ORDER_CANCELLATION_REASON = "Order cancellation";
export const ORDER_DELETE_REASON = "Order deleted";
export const ORDER_ITEM_DELETE_REASON = "Order item removed";

export function orderAdjustmentNote(orderNumber: string) {
  return `Order ${orderNumber}`;
}

export function orderItemRemovedNote(productName: string, sku: string, quantity: number) {
  return `Removed item: ${productName} (${sku}) × ${quantity}`;
}
