import { priceSaving } from '@/lib/catalog/pricing';
import { formatCents } from '@/lib/catalog/cart-item';

type SaleProduct = { price: number; previousPrice?: number };
export function ProductSaleBadge({ product }: { product: SaleProduct }) {
  const saving = priceSaving(Math.round(product.price * 1000), product.previousPrice == null ? null : Math.round(product.previousPrice * 1000));
  return saving ? <span className="sale-ribbon">Sale <strong>{saving.percent}% off</strong></span> : null;
}
export function ProductSavings({ product }: { product: SaleProduct }) {
  const saving = priceSaving(Math.round(product.price * 1000), product.previousPrice == null ? null : Math.round(product.previousPrice * 1000));
  return saving ? <p className="sale-saving">Save {formatCents(saving.cents)} ({saving.percent}%)</p> : null;
}
export function PriceBreakdown({ priceCents, originalPriceCents, quantity = 1 }: { priceCents: number; originalPriceCents?: number | null; quantity?: number }) {
  const saving = priceSaving(priceCents, originalPriceCents);
  return <span className="price-breakdown">
    {saving && <><span>Original: <del>{formatCents(originalPriceCents! * quantity)}</del></span><span className="sale-saving">Discount: −{formatCents(saving.cents * quantity)} ({saving.percent}%)</span></>}
    <strong>{saving ? 'Final: ' : ''}{formatCents(priceCents * quantity)}</strong>
  </span>;
}

export function DiscountSummary({ lines }: { lines: { priceCents: number; originalPriceCents?: number | null; quantity: number }[] }) {
  const finalCents = lines.reduce((total, line) => total + line.priceCents * line.quantity, 0);
  const originalCents = lines.reduce((total, line) => total + Math.max(line.priceCents, line.originalPriceCents ?? line.priceCents) * line.quantity, 0);
  if (originalCents <= finalCents) return null;
  return <div className="discount-summary"><h3>Item pricing</h3><PriceBreakdown priceCents={finalCents} originalPriceCents={originalCents}/></div>;
}
