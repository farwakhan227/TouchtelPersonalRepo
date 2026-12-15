'use client';
import { useEffect, useState } from 'react';
import { formatCents } from '@/lib/catalog/cart-item';

type Quote = { voucher: { code: string; percent: number; applicability: string; endsAt: string } | null; discountCents: number; subtotalCents: number; deliveryCents: number; taxCents: number; totalCents: number };
export function useVoucherCheckout(items: { id: string; quantity: number; stockQuantity: number }[], enabled: boolean, fulfillment = 'pickup') {
  const [code, setCode] = useState('');
  const [draft, setDraft] = useState('');
  const [revision, setRevision] = useState(0);
  const [result, setResult] = useState<{ key: string; quote?: Quote; error?: string } | null>(null);
  const lines = JSON.stringify(items.filter(item => item.stockQuantity > 0).map(({ id, quantity }) => ({ id, quantity })));
  const key = JSON.stringify([lines, code, revision, fulfillment]);
  useEffect(() => {
    if (!enabled || lines === '[]') return;
    const controller = new AbortController();
    let interval: ReturnType<typeof setInterval> | undefined;
    async function refresh() {
      try {
        const response = await fetch('/api/checkout/quote', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ items: JSON.parse(lines), voucherCode: code || undefined, fulfillment }), signal: controller.signal, cache: 'no-store' });
        const body = await response.json();
        if (controller.signal.aborted) return;
        setResult(response.ok ? { key, quote: body } : { key, error: body.message ?? 'Voucher could not be checked.' });
      } catch { if (!controller.signal.aborted) setResult({ key, error: 'Prices could not be checked. Please try again.' }); }
    }
    void refresh();
    interval = setInterval(refresh, 15000);
    return () => { controller.abort(); clearInterval(interval); };
  }, [enabled, lines, code, key, fulfillment]);
  const current = result?.key === key ? result : null;
  return { quote: current?.quote, error: current?.error, pending: enabled && !current, draft, setDraft,
    apply: () => { setCode(draft.trim().toUpperCase()); setRevision(value => value + 1); },
    remove: () => { setCode(''); setDraft(''); setRevision(value => value + 1); },
    retry: () => setRevision(value => value + 1), requested: Boolean(code) };
}
export function VoucherCheckout({ voucher, locked }: { voucher: ReturnType<typeof useVoucherCheckout>; locked: boolean }) {
  return <section className="checkout-voucher" aria-label="Voucher">
    <label htmlFor="voucher-code">Coupon / voucher code</label>
    <div className="checkout-voucher-input"><input id="voucher-code" maxLength={40} value={voucher.draft} onChange={event => voucher.setDraft(event.target.value)} onKeyDown={event => { if (event.key === 'Enter') { event.preventDefault(); if (!locked && !voucher.pending && voucher.draft.trim()) voucher.apply(); } }} disabled={locked} autoCapitalize="characters" placeholder="Enter code"/>
      <button type="button" className="button" disabled={locked || voucher.pending || !voucher.draft.trim()} onClick={voucher.apply}>Apply</button></div>
    {voucher.pending && <p role="status">Checking prices…</p>}
    {voucher.error && <p role="alert">{voucher.error} <button type="button" disabled={locked} onClick={voucher.retry}>Try again</button></p>}
    {voucher.quote?.voucher && <p role="status">Applied: <strong>{voucher.quote.voucher.code}</strong> · {voucher.quote.voucher.percent}% · Saving {formatCents(voucher.quote.discountCents)}{voucher.quote.voucher.applicability === 'non-sale' && <small> Only items without existing discounts are eligible.</small>}</p>}
    {voucher.requested && <button type="button" disabled={locked} onClick={voucher.remove}>Remove coupon</button>}
  </section>;
}
