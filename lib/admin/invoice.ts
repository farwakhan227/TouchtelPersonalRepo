import { formatTorontoDateTime } from "@/lib/admin/calendar-date";
import { contact } from "@/lib/contact";
import { walkInPaymentLabels } from "@/lib/orders/status";
import { formatCents } from "@/lib/server/catalog/text";

/** Everything the printable invoice needs, pre-formatted as strings so it can be passed to a client component. */
export type InvoiceData = {
  kind: "sale" | "repair";
  title: string;
  number: string;
  dateLabel: string;
  business: { name: string; address: string; phone: string; email: string; website: string };
  customer: { name: string; phone?: string; email?: string };
  /** Extra "label: value" rows (device, service, issue, ...). */
  details: { label: string; value: string }[];
  lines: { name: string; sub?: string; qty: number; unit: string; tax?: string; total: string; note?: string }[];
  /** Whether the line table should show a tax column on full-size invoices. */
  showTax: boolean;
  totals: { label: string; value: string; strong?: boolean }[];
  payments: { label: string; value: string }[];
  footer?: string;
};

const business = {
  name: contact.businessName,
  address: contact.address,
  phone: contact.phone,
  email: contact.email,
  website: contact.website.replace(/^https?:\/\//, ""),
};

function formatWhen(value: string) {
  return formatTorontoDateTime(value);
}

export function buildSaleInvoice(input: {
  order: {
    orderNumber: string;
    createdAt: string;
    customerName: string;
    customerEmail: string | null;
    customerPhone: string | null;
    subtotalCents: number;
    voucherCode: string | null;
    voucherPercent: number | null;
    voucherDiscountCents: number;
    deliveryCents: number;
    taxCents: number;
    totalCents: number;
  };
  items: { productName: string; sku: string; quantity: number; unitPriceCents: number; taxCents: number; lineTotalCents: number; voucherDiscountCents: number }[];
  payments: { method: string; amountCents: number; note: string | null }[];
  footer?: string | null;
}): InvoiceData {
  const { order, items, payments } = input;
  const paidCents = payments.reduce((sum, payment) => sum + payment.amountCents, 0);
  const pendingCents = Math.max(0, order.totalCents - paidCents);
  const totals: InvoiceData["totals"] = [];
  if (order.voucherDiscountCents > 0) {
    totals.push({ label: "Subtotal", value: formatCents(order.subtotalCents + order.voucherDiscountCents) });
    totals.push({
      label: order.voucherCode ? `Voucher ${order.voucherCode}` : `Discount${order.voucherPercent ? ` (${order.voucherPercent}%)` : ""}`,
      value: `-${formatCents(order.voucherDiscountCents)}`,
    });
  } else {
    totals.push({ label: "Subtotal", value: formatCents(order.subtotalCents) });
  }
  if (order.deliveryCents > 0) totals.push({ label: "Delivery", value: formatCents(order.deliveryCents) });
  totals.push({ label: "Tax", value: formatCents(order.taxCents) });
  totals.push({ label: "Total", value: formatCents(order.totalCents), strong: true });
  totals.push({ label: "Paid", value: formatCents(paidCents) });
  if (pendingCents > 0) totals.push({ label: "Balance due", value: formatCents(pendingCents), strong: true });

  return {
    kind: "sale",
    title: "Sales Invoice",
    number: order.orderNumber,
    dateLabel: formatWhen(order.createdAt),
    business,
    customer: {
      name: order.customerName,
      phone: order.customerPhone ?? undefined,
      email: order.customerEmail ?? undefined,
    },
    details: [],
    lines: items.map((item) => ({
      name: item.productName,
      sub: item.sku ? `SKU ${item.sku}` : undefined,
      qty: item.quantity,
      unit: formatCents(item.unitPriceCents),
      tax: formatCents(item.taxCents),
      total: formatCents(item.lineTotalCents),
      note: item.voucherDiscountCents > 0 ? `Voucher -${formatCents(item.voucherDiscountCents)}` : undefined,
    })),
    showTax: true,
    totals,
    payments: payments.map((payment) => ({
      label: walkInPaymentLabels[payment.method as keyof typeof walkInPaymentLabels] ?? payment.method,
      value: formatCents(payment.amountCents),
    })),
    footer: input.footer ?? undefined,
  };
}

const repairPaymentLabels: Record<string, string> = { cash: "Cash", card: "Card machine", etransfer: "E-Transfer" };

export function buildRepairInvoice(input: {
  repair: {
    repairNumber: string;
    createdAt: string;
    customerName: string;
    customerEmail: string;
    customerPhone: string;
    deviceType: string;
    brand: string;
    model: string;
    serialNumber: string | null;
    serviceType: string;
    issueDescription: string;
    estimatedCostCents: number | null;
    finalCostCents: number | null;
    taxMode?: "add" | "included" | null;
    taxRateBps?: number | null;
    subtotalCents?: number | null;
    taxCents?: number | null;
  };
  payments: { method: string; amountCents: number }[];
  footer?: string | null;
}): InvoiceData {
  const { repair, payments } = input;
  const hasPrice = repair.finalCostCents != null || repair.estimatedCostCents != null;
  const totalCents = repair.finalCostCents ?? repair.estimatedCostCents ?? 0;
  // Repairs saved with a tax option show the breakdown; older repairs keep the single total.
  const breakdown =
    repair.taxMode && repair.finalCostCents != null && repair.subtotalCents != null && repair.taxCents != null
      ? { subtotalCents: repair.subtotalCents, taxCents: repair.taxCents, rateBps: repair.taxRateBps ?? 0 }
      : null;
  const percent = breakdown ? breakdown.rateBps / 100 : 0;
  const totals: InvoiceData["totals"] = breakdown
    ? [
        { label: "Subtotal", value: formatCents(breakdown.subtotalCents) },
        { label: `HST (${Number.isInteger(percent) ? percent : percent.toFixed(2)}%)`, value: formatCents(breakdown.taxCents) },
        { label: "Total", value: formatCents(totalCents), strong: true },
      ]
    : hasPrice
      ? [{ label: "Estimated total", value: formatCents(totalCents), strong: true }]
      : [];

  const details: InvoiceData["details"] = [
    { label: "Device", value: [repair.deviceType, repair.brand, repair.model].filter(Boolean).join(" · ") },
  ];
  if (repair.serialNumber) details.push({ label: "Serial / IMEI", value: repair.serialNumber });
  details.push({ label: "Issue", value: repair.issueDescription });

  return {
    kind: "repair",
    title: "Repair Invoice",
    number: repair.repairNumber,
    dateLabel: formatWhen(repair.createdAt),
    business,
    customer: {
      name: repair.customerName,
      phone: repair.customerPhone || undefined,
      email: repair.customerEmail || undefined,
    },
    details,
    lines: [
      {
        name: repair.serviceType,
        sub: [repair.brand, repair.model].filter(Boolean).join(" "),
        qty: 1,
        unit: hasPrice ? formatCents(breakdown ? breakdown.subtotalCents : totalCents) : "",
        total: hasPrice ? formatCents(breakdown ? breakdown.subtotalCents : totalCents) : "",
      },
    ],
    showTax: false,
    totals,
    payments: payments.map((payment) => ({
      label: repairPaymentLabels[payment.method] ?? payment.method,
      value: formatCents(payment.amountCents),
    })),
    footer: input.footer ?? undefined,
  };
}
