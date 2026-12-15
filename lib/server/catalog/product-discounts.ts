import { percentageSalePrice } from '@/lib/catalog/pricing';
import { CatalogError } from '@/lib/server/catalog/errors';

export function productDiscount(form: FormData, priceCents: number, onlinePriceCents: number | null | undefined, compareAtPriceCents: number | null, promotionalPriceCents: number | null | undefined, redirectTo: string) {
  if (!form.has('discountMethod')) return { compareAtPriceCents, promotionalPriceCents };
  const method = String(form.get('discountMethod'));
  const regularCents = onlinePriceCents ?? priceCents;
  const percentText = String(form.get('discountPercent') ?? '').trim();
  const invalid = () => { throw new CatalogError('invalid-discount', redirectTo); };
  if (method === 'none') {
    if (percentText || compareAtPriceCents != null || promotionalPriceCents != null) invalid();
    return { compareAtPriceCents: null, promotionalPriceCents: null };
  }
  if (method === 'compare') {
    if (percentText || promotionalPriceCents != null || compareAtPriceCents == null || compareAtPriceCents <= regularCents) invalid();
    return { compareAtPriceCents, promotionalPriceCents: null };
  }
  if (method === 'percentage') {
    if (!/^\d{1,2}$/.test(percentText) || Number(percentText) < 1 || Number(percentText) > 99 || compareAtPriceCents != null || promotionalPriceCents != null || regularCents <= 0) invalid();
    return { compareAtPriceCents: null, promotionalPriceCents: percentageSalePrice(regularCents, Number(percentText)) };
  }
  if (method === 'sale-price') {
    if (percentText || compareAtPriceCents != null || promotionalPriceCents == null || promotionalPriceCents < 0) invalid();
    return { compareAtPriceCents: null, promotionalPriceCents };
  }
  return invalid();
}
