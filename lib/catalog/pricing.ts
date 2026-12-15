/** Shared integer-cent prices for catalog display, carts and server checkout. */
export function productPricing(product: { priceCents: number; onlinePriceCents?: number | null; promotionalPriceCents?: number | null; compareAtPriceCents?: number | null }) {
  const regularCents = product.onlinePriceCents ?? product.priceCents;
  const priceCents = product.promotionalPriceCents ?? regularCents;
  const comparison = product.promotionalPriceCents != null ? regularCents : product.compareAtPriceCents;
  const originalPriceCents = comparison != null && comparison > priceCents ? comparison : null;
  return { priceCents, originalPriceCents };
}

export function percentageSalePrice(priceCents: number, percent: number) {
  if (!Number.isSafeInteger(priceCents) || priceCents < 0 || !Number.isInteger(percent) || percent < 1 || percent > 99) throw new Error('invalid-discount');
  return Number((BigInt(priceCents) * BigInt(100 - percent) + BigInt(50)) / BigInt(100));
}

export function priceSaving(priceCents: number, originalPriceCents?: number | null) {
  if (originalPriceCents == null || originalPriceCents <= priceCents) return null;
  const cents = originalPriceCents - priceCents;
  const percent = Math.round(cents * 1000 / originalPriceCents) / 10;
  return { cents, percent };
}
