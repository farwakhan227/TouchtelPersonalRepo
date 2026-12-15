import { priceWithTax } from '@/lib/catalog/tax';

export type VoucherRule = {
  code: string;
  percent: number;
  headline?: string | null;
  applicability: 'all' | 'non-sale' | 'stacking';
  state: 'active' | 'inactive' | 'cancelled';
  startsAt: string;
  endsAt: string;
};

/** Left-side offer line. Uses the admin headline when set, otherwise the default wording with the live percent. */
export function voucherHeadline(voucher: Pick<VoucherRule, 'percent' | 'headline'>) {
  const custom = voucher.headline?.trim();
  return custom || `Enjoy ${voucher.percent}% off your first online purchase.`;
}
export type VoucherLine = { id: string; quantity: number; priceCents: number; originalPriceCents?: number | null; taxRate?: number; taxIncluded?: boolean };

export function voucherStatus(voucher: VoucherRule, now = Date.now()) {
  if (voucher.state === 'cancelled') return 'Cancelled';
  if (Date.parse(voucher.endsAt) <= now) return 'Expired';
  if (voucher.state === 'inactive') return 'Inactive';
  if (Date.parse(voucher.startsAt) > now) return 'Scheduled';
  return 'Active';
}

export function voucherError(voucher: VoucherRule | null, now = Date.now()) {
  if (!voucher) return 'voucher-invalid';
  const status = voucherStatus(voucher, now);
  if (status === 'Cancelled') return 'voucher-cancelled';
  if (status === 'Expired') return 'voucher-expired';
  if (status !== 'Active') return 'voucher-inactive';
  if (!Number.isInteger(voucher.percent) || voucher.percent < 1 || voucher.percent > 99 || !['all', 'non-sale', 'stacking'].includes(voucher.applicability) || !Number.isFinite(Date.parse(voucher.startsAt)) || !Number.isFinite(Date.parse(voucher.endsAt))) return 'voucher-invalid';
  return null;
}

/** Round the eligible basket once, then distribute pennies deterministically by remainder. */
export function voucherPricing(lines: VoucherLine[], voucher: VoucherRule | null) {
  const isSale = (line: VoucherLine) => (line.originalPriceCents ?? 0) > line.priceCents;
  if (voucher?.applicability === 'all' && lines.some(isSale)) throw new Error('voucher-sale-items');
  const amounts = lines.map(line => {
    const amount = line.priceCents * line.quantity;
    if (!Number.isSafeInteger(amount) || amount < 0 || !Number.isInteger(line.quantity) || line.quantity < 1) throw new Error('invalid-quantity');
    return amount;
  });
  const eligible = lines.map(line => Boolean(voucher && (voucher.applicability !== 'non-sale' || !isSale(line))));
  const eligibleSubtotalCents = amounts.reduce((sum, amount, i) => sum + (eligible[i] ? amount : 0), 0);
  if (!Number.isSafeInteger(eligibleSubtotalCents)) throw new Error('invalid-quantity');
  if (voucher && eligibleSubtotalCents === 0) throw new Error('voucher-sale-items');
  const percent = BigInt(voucher?.percent ?? 0);
  const discountCents = Number((BigInt(eligibleSubtotalCents) * percent + BigInt(50)) / BigInt(100));
  const discounts = amounts.map((amount, i) => eligible[i] ? Number(BigInt(amount) * percent / BigInt(100)) : 0);
  let pennies = discountCents - discounts.reduce((a, b) => a + b, 0);
  const ranked = amounts.map((amount, i) => ({ i, remainder: eligible[i] ? Number(BigInt(amount) * percent % BigInt(100)) : -1 }))
    .sort((a, b) => b.remainder - a.remainder || lines[a.i].id.localeCompare(lines[b.i].id));
  for (const { i } of ranked) if (pennies > 0 && eligible[i]) { discounts[i]++; pennies--; }
  const pricedLines = lines.map((line, i) => ({ ...line, voucherDiscountCents: discounts[i], lineTotalCents: amounts[i] - discounts[i],
    ...priceWithTax(amounts[i] - discounts[i], line.taxRate, line.taxIncluded, 1) }));
  const subtotalCents = pricedLines.reduce((sum, line) => sum + line.subtotalCents, 0);
  const taxCents = pricedLines.reduce((sum, line) => sum + line.taxCents, 0);
  const totalCents = subtotalCents + taxCents;
  if (![subtotalCents, taxCents, totalCents].every(Number.isSafeInteger)) throw new Error('invalid-quantity');
  return { lines: pricedLines, eligibleSubtotalCents, discountCents, subtotalCents, taxCents, totalCents };
}
