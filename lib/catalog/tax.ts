/** Rates are integer basis points: 1300 = 13%. Money is integer cents. */
export function parseTaxRate(value: unknown): number {
  const text = String(value ?? '').trim();
  if (!/^\d{1,3}(?:\.\d{1,2})?$/.test(text)) throw new Error('invalid-tax');
  const [whole, fraction = ''] = text.split('.');
  const rate = Number(whole) * 100 + Number(fraction.padEnd(2, '0'));
  if (rate > 10000) throw new Error('invalid-tax');
  return rate;
}
export function taxLabel(product: { taxRate?: number; taxIncluded?: boolean }) {
  return product.taxIncluded ? 'Tax included' : '+ ' + ((product.taxRate ?? 0) / 100) + '% tax';
}
export function priceWithTax(priceCents: number, taxRate = 0, taxIncluded = false, quantity = 1) {
  if (![priceCents, taxRate, quantity].every(Number.isSafeInteger) || priceCents < 0 || quantity < 1 || taxRate < 0 || taxRate > 10000) throw new Error('Invalid tax input');
  const displayed = BigInt(priceCents) * BigInt(quantity);
  const denominator = BigInt(taxIncluded ? 10000 + taxRate : 10000);
  // Truncate to the money unit (millicents) — keep exact 3-decimal amounts, no half-up.
  const tax = (displayed * BigInt(taxRate)) / denominator;
  const base = taxIncluded ? displayed - tax : displayed;
  const total = base + tax;
  if (total > BigInt(Number.MAX_SAFE_INTEGER)) throw new Error('Money overflow');
  return { subtotalCents: Number(base), taxCents: Number(tax), totalCents: Number(total) };
}
/** Split a card charge into the tax it already contains. The charged amount does not change. */
export function cardPaymentTaxInfo(amountCents: number, taxRate: number) {
  const priced = priceWithTax(amountCents, taxRate, true);
  return { amountCents: priced.totalCents, taxCents: priced.taxCents, preTaxCents: priced.subtotalCents };
}
export function taxTotals(lines: { priceCents: number; quantity: number; taxRate?: number; taxIncluded?: boolean }[]) {
  const totals = lines.reduce((sum, line) => {
    const value = priceWithTax(line.priceCents, line.taxRate, line.taxIncluded, line.quantity);
    return { subtotalCents: sum.subtotalCents + value.subtotalCents, taxCents: sum.taxCents + value.taxCents, totalCents: sum.totalCents + value.totalCents };
  }, { subtotalCents: 0, taxCents: 0, totalCents: 0 });
  if (!Object.values(totals).every(Number.isSafeInteger)) throw new Error('Money overflow');
  return totals;
}
