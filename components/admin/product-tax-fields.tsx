'use client';
import { useState } from 'react';
import { parseTaxRate, priceWithTax } from '@/lib/catalog/tax';
import { percentageSalePrice, priceSaving } from '@/lib/catalog/pricing';
import { formatCents } from '@/lib/catalog/cart-item';

function cents(value: string) {
  if (!/^\d+(?:\.\d{1,3})?$/.test(value)) return null;
  const [whole, fraction = ''] = value.split('.');
  const amount = Number(whole) * 1000 + Number(fraction.padEnd(3, '0').slice(0, 3));
  return Number.isSafeInteger(amount) ? amount : null;
}
const inputPrice = (value?: number | null) => {
  if (value == null) return '';
  const n = Math.abs(Math.trunc(value));
  return `${Math.floor(n / 1000)}.${String(n % 1000).padStart(3, '0')}`;
};

export function ProductTaxFields({ priceCents = 0, onlinePriceCents, promotionalPriceCents, compareAtPriceCents, taxRate = 0, taxIncluded = false }: { priceCents?: number; onlinePriceCents?: number | null; promotionalPriceCents?: number | null; compareAtPriceCents?: number | null; taxRate?: number; taxIncluded?: boolean }) {
  const normal = onlinePriceCents ?? priceCents;
  const inferred = promotionalPriceCents != null && normal > 0 ? Math.round((normal - promotionalPriceCents) * 100 / normal) : 0;
  const exactPercent = inferred >= 1 && inferred <= 99 && percentageSalePrice(normal, inferred) === promotionalPriceCents;
  const initialMethod = promotionalPriceCents != null ? exactPercent ? 'percentage' : 'sale-price' : compareAtPriceCents != null ? 'compare' : 'none';
  const [method, setMethod] = useState(initialMethod);
  const [price, setPrice] = useState(priceCents ? inputPrice(priceCents) : '');
  const [online, setOnline] = useState(inputPrice(onlinePriceCents));
  const [comparison, setComparison] = useState(inputPrice(compareAtPriceCents));
  const [percent, setPercent] = useState(exactPercent ? String(inferred) : '10');
  const [salePrice, setSalePrice] = useState(inputPrice(promotionalPriceCents));
  const [rate, setRate] = useState(String(taxRate / 100));
  const [included, setIncluded] = useState(taxIncluded);
  const regular = online ? cents(online) : cents(price);
  let preview = null;
  let saving = null;
  try {
    let final = regular;
    let original = method === 'compare' ? cents(comparison) : null;
    if (method === 'percentage' && regular != null) {
      final = percentageSalePrice(regular, Number(percent)); original = regular;
    } else if (method === 'sale-price') { final = cents(salePrice); original = regular; }
    if (final != null) { preview = priceWithTax(final, parseTaxRate(rate), included); saving = priceSaving(final, original); }
  } catch { /* Browser and server validation explain invalid inputs. */ }
  return <>
    <label>Normal selling price (CAD)<input name="price" required inputMode="decimal" value={price} onChange={e => setPrice(e.target.value)} /></label>
    <label>Online price override (CAD, optional)<input name="onlinePrice" inputMode="decimal" value={online} onChange={e => setOnline(e.target.value)} /></label>
    <label>Discount method<select name="discountMethod" value={method} onChange={e => setMethod(e.target.value)}><option value="none">No discount</option><option value="compare">Compare-at price</option><option value="percentage">Percentage discount</option>{initialMethod === 'sale-price' && <option value="sale-price">Existing sale price</option>}</select></label>
    {method === 'compare' ? <label>Compare-at price (CAD)<input name="compareAtPrice" type="number" min={regular == null ? 0 : (regular + 1) / 1000} step="0.001" required value={comparison} onChange={e => setComparison(e.target.value)} /></label> : <input type="hidden" name="compareAtPrice" value="" />}
    {method === 'percentage' && <label>Discount percentage<input name="discountPercent" type="number" min="1" max="99" step="1" required value={percent} onChange={e => setPercent(e.target.value)} /></label>}
    {method === 'sale-price' ? <label>Existing sale price (CAD)<input name="promotionalPrice" inputMode="decimal" required value={salePrice} onChange={e => setSalePrice(e.target.value)} /></label> : <input type="hidden" name="promotionalPrice" value="" />}
    <label>Tax percentage<input name="taxRate" type="number" min="0" max="100" step="0.01" required value={rate} onChange={e => setRate(e.target.value)} /></label>
    <label className="admin-check admin-wide"><input type="hidden" name="taxIncluded" value="0" /><input type="checkbox" name="taxIncluded" value="1" checked={included} onChange={e => setIncluded(e.target.checked)} />Tax included in displayed price</label>
    <div className="admin-wide" aria-live="polite">{preview ? <>
      {saving && <p>Saving: {formatCents(saving.cents)} ({saving.percent}%)</p>}
      <p>Final selling price: {formatCents(included ? preview.totalCents : preview.subtotalCents)}</p><p>Base price: {formatCents(preview.subtotalCents)}</p><p>Tax rate: {rate}%</p><p>{included ? 'Tax included' : 'Tax amount'}: {formatCents(preview.taxCents)}</p><p>Customer price: {formatCents(preview.totalCents)}</p>
    </> : <p>Enter a valid price, discount and tax rate to preview.</p>}</div>
  </>;
}
