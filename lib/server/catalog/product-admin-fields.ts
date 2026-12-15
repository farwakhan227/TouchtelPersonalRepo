import { productAdminTextFields, productAdminMoneyFields, productAdminFlagFields, type ProductAdminMetadata } from '@/lib/catalog/product-admin-fields';
import { CatalogError } from '@/lib/server/catalog/errors';
import { optionalCents, parseWholeNumber } from '@/lib/server/catalog/text';

/** Omitted fields are left untouched, including submissions from older forms. */
export function parseProductAdminMetadata(form: FormData, redirectTo: string): Partial<ProductAdminMetadata> {
  const result: Partial<ProductAdminMetadata> = {};
  const invalid = () => { throw new CatalogError('invalid-product-metadata', redirectTo); };
  const value = (key: string) => {
    const raw = form.get(key);
    if (typeof raw !== 'string') return invalid();
    return raw.trim();
  };
  for (const [key, , maxLength] of productAdminTextFields) {
    if (!form.has(key)) continue;
    const text = value(key);
    if (text.length > maxLength) invalid();
    Object.assign(result, { [key]: text || null });
  }
  for (const [key] of productAdminMoneyFields) {
    if (!form.has(key)) continue;
    const cents = optionalCents(value(key), 'invalid-product-metadata', redirectTo);
    if (cents !== null && cents > 2147483647) invalid();
    Object.assign(result, { [key + 'Cents']: cents });
  }
  for (const [key] of productAdminFlagFields) {
    if (!form.has(key)) continue;
    const flag = value(key);
    if (!['', '0', '1'].includes(flag)) invalid();
    Object.assign(result, { [key]: flag === '' ? null : flag === '1' });
  }
  if (form.has('reorderLevel')) {
    const text = value('reorderLevel');
    const count = text ? parseWholeNumber(text, 'invalid-product-metadata', redirectTo) : null;
    if (count !== null && count > 2147483647) invalid();
    result.reorderLevel = count;
  }
  if (form.has('commissionPercent')) {
    const bps = optionalCents(value('commissionPercent'), 'invalid-product-metadata', redirectTo);
    if (bps !== null && bps > 10000) invalid();
    result.commissionPercentBps = bps;
  }
  return result;
}
