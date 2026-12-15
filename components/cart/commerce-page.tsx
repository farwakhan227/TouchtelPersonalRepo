'use client';
import { PriceBreakdown, DiscountSummary } from '@/components/catalog/sale-pricing';

import { useEffect, useState, type FormEvent } from 'react';
import { ShoppingBag, ArrowRight, Trash2, MapPin } from 'lucide-react';
import { SiteHeader } from '@/components/site/site-header';
import { SiteFooter } from '@/components/site/site-footer';
import { CatalogImage } from '@/components/catalog/catalog-image';
import { cartImage, formatCents } from '@/lib/catalog/cart-item';
import { CanadianAddressFields } from '@/components/address/canadian-address-fields';
import { normalizeCanadianCountry, normalizeCanadianPhone, normalizeCanadianPostalCode, normalizeCanadianProvince } from '@/lib/address/canada';
import { checkoutErrorMessage, checkoutErrorMessages } from '@/lib/orders/messages';
import { etransferAmountMessage, validateEtransferDraft } from '@/lib/payments/etransfer-fields';
import { contact } from '@/lib/contact';
import { GuestAccountNotice } from '@/components/account/guest-account-notice';
import { CardPayment } from './card-payment';
import { CheckoutDialogs } from './checkout-dialogs';
import { EtransferCheckoutFields } from './etransfer-checkout-fields';
import { useCart } from './cart-provider';
import {useVoucherCheckout, VoucherCheckout} from './voucher-checkout';

const CHECKOUT_ATTEMPT_KEY = 'touchtel-checkout-attempt-v1';

function currentCheckoutAttempt() {
  const existing = window.localStorage.getItem(CHECKOUT_ATTEMPT_KEY);
  if (existing && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(existing)) return existing;
  const created = crypto.randomUUID();
  window.localStorage.setItem(CHECKOUT_ATTEMPT_KEY, created);
  return window.localStorage.getItem(CHECKOUT_ATTEMPT_KEY) || created;
}

function retireCheckoutAttempt() {
  window.localStorage.removeItem(CHECKOUT_ATTEMPT_KEY);
}

type CheckoutProfile = {
  name: string;
  email: string;
  phone: string;
  addressLine1: string;
  addressLine2: string;
  city: string;
  region: string;
  postalCode: string;
  country: string;
};

export function CommercePage({ checkout = false, profile = null, payments = { etransfer: false, card: false, stripePublishableKey: null } }: { checkout?: boolean; profile?: CheckoutProfile | null; payments?: { etransfer: boolean; card: boolean; stripePublishableKey: string | null } }) {
  const { items, subtotalCents, taxCents, totalCents, count, ready, update, clear } = useCart();
  const [paymentMethod, setPaymentMethod] = useState<'cod' | 'shipping' | 'etransfer' | 'card'>('cod');
  const voucher = useVoucherCheckout(items, checkout && ready && items.length > 0, paymentMethod === 'cod' ? 'pickup' : 'shipping');
  const payableSubtotal = voucher.quote?.subtotalCents ?? subtotalCents;
  const payableTax = voucher.quote?.taxCents ?? taxCents;
  const taxPercentages = [...new Set(items.filter(item => item.stockQuantity > 0).map(item => (item.taxRate ?? 0) / 100))].sort((a, b) => a - b).map(rate => `${rate}%`).join(', ');
  const payableTotal = voucher.quote?.totalCents ?? totalCents;
  const [submitting, setSubmitting] = useState(false);
  const [cardBody, setCardBody] = useState<Record<string, unknown> | null>(null);
  const [confirm, setConfirm] = useState<'cod' | 'etransfer' | 'card' | null>(null);
  const [pendingBody, setPendingBody] = useState<Record<string, unknown> | null>(null);
  const [success, setSuccess] = useState<{ orderNumber: string; method: 'cod' | 'etransfer' | 'card'; accountUrl?: string } | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Partial<Record<'customerName' | 'email' | 'phone' | 'addressLine1' | 'city' | 'region' | 'postalCode' | 'country', string>>>({});
  const [etransferErrors, setEtransferErrors] = useState<ReturnType<typeof validateEtransferDraft>>({});
  const [etransferDraft, setEtransferDraft] = useState<{ amount: string; paidAt: string; email: string; reference: string; note: string; proof: File } | null>(null);

  useEffect(() => {
    if (!checkout) return;
    currentCheckoutAttempt();
  }, [checkout]);

  function checkoutPayload(form: FormData, method: string) {
    const payable = items.filter((item) => item.stockQuantity > 0);
    return {
      customerName: form.get('customerName'),
      email: form.get('email'),
      phone: form.get('phone'),
      addressLine1: form.get('addressLine1'),
      addressLine2: form.get('addressLine2'),
      city: form.get('city'),
      region: form.get('region'),
      postalCode: form.get('postalCode'),
      country: form.get('country'),
      customerNote: form.get('customerNote'),
      paymentMethod: method,
      fulfillment: paymentMethod === 'cod' ? 'pickup' : 'shipping',
      voucherCode: voucher.quote?.voucher?.code,
      items: payable.map((item) => ({ id: item.id, quantity: item.quantity })),
    };
  }

  async function placeOrder(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!checkout || submitting || voucher.pending || voucher.error) return;
    const payable = items.filter((item) => item.stockQuantity > 0);
    if (!payable.length) {
      setProblem(checkoutErrorMessage('empty-cart'));
      return;
    }
    const form = new FormData(event.currentTarget);
    if (paymentMethod === 'cod') {
      for (const [name, value] of Object.entries({ addressLine1: contact.addressLine, addressLine2: '', city: 'Scarborough', region: 'Ontario', postalCode: 'M1V 5P6', country: 'Canada' })) form.set(name, value);
    }
    const details = {
      customerName: String(form.get('customerName') ?? '').trim(),
      email: String(form.get('email') ?? '').trim(),
      phone: String(form.get('phone') ?? '').trim(),
      addressLine1: String(form.get('addressLine1') ?? '').trim(),
      city: String(form.get('city') ?? '').trim(),
      region: String(form.get('region') ?? '').trim(),
      postalCode: String(form.get('postalCode') ?? '').trim(),
      country: String(form.get('country') ?? '').trim(),
    };
    const nextErrors: typeof fieldErrors = {};
    if (details.customerName.length < 2) nextErrors.customerName = checkoutErrorMessages['invalid-name'];
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(details.email)) nextErrors.email = checkoutErrorMessages['invalid-email'];
    if (!normalizeCanadianPhone(details.phone)) nextErrors.phone = checkoutErrorMessages['invalid-phone'];
    if (details.addressLine1.length < 4) nextErrors.addressLine1 = checkoutErrorMessages['invalid-address'];
    if (details.city.length < 2 || !/[A-Za-z]/.test(details.city)) nextErrors.city = checkoutErrorMessages['invalid-city'];
    if (!normalizeCanadianProvince(details.region)) nextErrors.region = checkoutErrorMessages['invalid-region'];
    if (!normalizeCanadianPostalCode(details.postalCode)) nextErrors.postalCode = checkoutErrorMessages['invalid-postal'];
    if (!normalizeCanadianCountry(details.country)) nextErrors.country = checkoutErrorMessages['invalid-country'];
    setFieldErrors(nextErrors);
    const firstError = Object.keys(nextErrors)[0];
    if (firstError) {
      const field = event.currentTarget.elements.namedItem(firstError);
      if (field instanceof HTMLElement) field.focus();
      return;
    }
    const method = paymentMethod === 'shipping' ? 'cod' : String(form.get('paymentMethod') || 'cod');
    if (paymentMethod === 'shipping') form.set('customerNote', '[Fulfillment: Shipping]' + (form.get('customerNote') ? '\n' + String(form.get('customerNote')) : ''));
    if (method === 'card' && (!payments.card || !payments.stripePublishableKey)) {
      setProblem(checkoutErrorMessage('card-unavailable'));
      return;
    }
    if (method === 'etransfer' && !payments.etransfer) {
      setProblem(checkoutErrorMessage('etransfer-unavailable'));
      return;
    }
    if (method !== 'cod' && method !== 'etransfer' && method !== 'card') {
      setProblem(checkoutErrorMessage('invalid-payment'));
      return;
    }
    if (method === 'etransfer') {
      const proof = form.get('etransferProof');
      const errors = validateEtransferDraft({
        amount: String(form.get('etransferAmount') ?? ''),
        paidAt: String(form.get('etransferPaidAt') ?? ''),
        email: String(form.get('etransferEmail') ?? ''),
        proof: proof instanceof File ? proof : null,
        totalCents: payableTotal,
      });
      setEtransferErrors(errors);
      if (Object.keys(errors).length || !(proof instanceof File)) return;
      setEtransferDraft({
        amount: String(form.get('etransferAmount') ?? ''),
        paidAt: String(form.get('etransferPaidAt') ?? ''),
        email: String(form.get('etransferEmail') ?? ''),
        reference: String(form.get('etransferReference') ?? ''),
        note: String(form.get('etransferNote') ?? ''),
        proof,
      });
    } else {
      setEtransferErrors({});
      setEtransferDraft(null);
    }
    setPendingBody({ ...checkoutPayload(form, method), checkoutKey: method === 'card' ? undefined : currentCheckoutAttempt() });
    setConfirm(method);
  }

  async function continueCheckout() {
    if (!pendingBody || !confirm || submitting) return;
    if (confirm === 'card') {
      setCardBody(pendingBody);
      setConfirm(null);
      return;
    }
    setSubmitting(true);
    try {
      const etransferBody = confirm === 'etransfer' && etransferDraft ? new FormData() : null;
      if (etransferBody && etransferDraft) {
        etransferBody.set('checkout', JSON.stringify(pendingBody));
        etransferBody.set('etransferAmount', etransferDraft.amount);
        etransferBody.set('etransferPaidAt', etransferDraft.paidAt);
        etransferBody.set('etransferEmail', etransferDraft.email);
        etransferBody.set('etransferReference', etransferDraft.reference);
        etransferBody.set('etransferNote', etransferDraft.note);
        etransferBody.set('etransferProof', etransferDraft.proof);
      }
      const response = await fetch('/api/checkout', etransferBody
        ? { method: 'POST', body: etransferBody }
        : { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(pendingBody) });
      const body = (await response.json().catch(() => null)) as { orderNumber?: string; accountUrl?: string; error?: string; totalCents?: number } | null;
      if (!response.ok || !body?.orderNumber) {
        const code = typeof body?.error === 'string' ? body.error : 'unavailable';
        setProblem(code === 'etransfer-amount' && typeof body?.totalCents === 'number' ? etransferAmountMessage(body.totalCents) : checkoutErrorMessage(code));
        setSubmitting(false);
        setConfirm(null);
        return;
      }
      retireCheckoutAttempt();
      clear();
      setSuccess({ orderNumber: body.orderNumber, method: confirm, accountUrl: body.accountUrl });
      setConfirm(null);
      setSubmitting(false);
    } catch {
      setProblem(checkoutErrorMessage('unavailable'));
      setSubmitting(false);
      setConfirm(null);
    }
  }

  return (
    <>
      <SiteHeader active="Shop" />
      <main id="main" className="container commerce-page">
        <nav className="breadcrumbs" aria-label="Breadcrumb">
          <a href="/">Home</a>
          <span>›</span>
          <a href="/cart">Cart</a>
          {checkout && (
            <>
              <span>›</span>
              <span aria-current="page">Checkout</span>
            </>
          )}
        </nav>
        <div className="commerce-heading">
          <div>
            <span className="commerce-eyebrow">YOUR NEXT GREAT FIND</span>
            <h1>{checkout ? 'Checkout' : 'Your shopping cart'}</h1>
            <p>{checkout ? 'Tell us where to deliver this order.' : count + ' items selected. Make them yours.'}</p>
          </div>
          <div className="commerce-steps">
            <a className={!checkout ? 'current' : ''} href="/cart">1 · Cart</a>
            <span>—</span>
            <span className={checkout ? 'current' : ''}>2 · Checkout</span>
          </div>
        </div>
        {!ready ? (
          <p role="status">Loading your cart…</p>
        ) : !items.length ? (
          <section className="commerce-empty">
            <ShoppingBag size={56} />
            <h2>Your cart is waiting</h2>
            <p>Discover phones, computers and accessories for your everyday.</p>
            <a href="/shop" className="button">Explore products <ArrowRight size={18} /></a>
          </section>
        ) : (
          <form className="commerce-layout" onSubmit={placeOrder}>
            <section className="commerce-panel">
              {checkout ? (
                <>
                  <h2>{paymentMethod === 'cod' ? 'Pickup Details' : 'Delivery details'}</h2>
                  {paymentMethod === 'cod' && <div className="commerce-muted"><strong>Store Pickup</strong><p>{contact.address}</p><p>We’ll contact you when your order is ready.</p></div>}
                  <p className="commerce-muted">
                    {profile
                      ? 'Signed in. Your saved details are filled in, and this order will appear in My Orders.'
                      : 'Checking out as a guest. Log in if you want this order saved to an account.'}
                  </p>
                  {!profile ? <p className="commerce-muted"><a href="/login?next=/checkout">Log in</a> or continue as a guest. Fields marked * are required.</p> : <p className="commerce-muted">Fields marked * are required.</p>}
                  <div className="checkout-fields">
                    {([
                      { name: 'customerName', label: 'Full name', auto: 'name', wide: true, defaultValue: profile?.name ?? '' },
                      { name: 'email', label: 'Email address', auto: 'email', type: 'email', defaultValue: profile?.email ?? '' },
                      { name: 'phone', label: 'Phone number', auto: 'tel', type: 'tel', defaultValue: profile?.phone ?? '' },
                      { name: 'addressLine1', label: 'Street address', auto: 'address-line1', wide: true, defaultValue: profile?.addressLine1 ?? '' },
                      { name: 'city', label: 'City', auto: 'address-level2', defaultValue: profile?.city ?? '' },
                    ] as const).map((field) => (
                      <label key={field.name} hidden={paymentMethod === 'cod' && (field.name === 'addressLine1' || field.name === 'city')} className={'wide' in field && field.wide ? 'field-wide' : ''}>
                        {field.label} *
                        <input name={field.name} autoComplete={field.auto} type={'type' in field ? field.type : 'text'} required={paymentMethod !== 'cod' || (field.name !== 'addressLine1' && field.name !== 'city')} disabled={paymentMethod === 'cod' && (field.name === 'addressLine1' || field.name === 'city')} maxLength={field.name === 'phone' ? 40 : 200} defaultValue={field.defaultValue} placeholder={field.name === 'phone' ? '416-555-0199' : undefined} aria-invalid={fieldErrors[field.name] ? true : undefined} onChange={() => setFieldErrors((current) => ({ ...current, [field.name]: undefined }))} />
                        {fieldErrors[field.name] ? <span className="field-error">{fieldErrors[field.name]}</span> : null}
                      </label>
                    ))}
                    <CanadianAddressFields
                      disabled={paymentMethod === 'cod'}
                      required={paymentMethod !== 'cod'}
                      regionDefault={normalizeCanadianProvince(profile?.region) ?? ''}
                      postalDefault={normalizeCanadianPostalCode(profile?.postalCode) ?? ''}
                      errors={fieldErrors}
                      onClear={(field) => setFieldErrors((current) => ({ ...current, [field]: undefined }))}
                    />
                    <label hidden={paymentMethod === 'cod'} className="field-wide">
                      Address line 2 (optional)
                      <input name="addressLine2" autoComplete="address-line2" maxLength={120} defaultValue={profile?.addressLine2 ?? ''} />
                    </label>
                    <label className="field-wide">
                      Order notes (optional)
                      <textarea name="customerNote" rows={4} placeholder="Anything you would like our team to know?" maxLength={1000} />
                    </label>
                  </div>
                  <div className="collection-note">
                    <MapPin size={24} />
                    <div>
                      <h3>Collection & delivery</h3>
                      <p>{contact.address}</p>
                      <p>Delivery fees are not charged online yet. Pay in cash when you pick up the order.</p>
                    </div>
                  </div>
                </>
              ) : (
                <>
                  <h2>Cart items <span>({count})</span></h2>
                  <div className="cart-lines">
                    {items.map((item) => {
                      const unavailable = item.stockQuantity <= 0;
                      const max = Math.max(item.stockQuantity, 1);
                      return (
                        <article className="cart-line" key={item.id}>
                          <a className="cart-line-image" href={'/product/' + item.slug}>
                            <CatalogImage image={cartImage(item)} label={item.name} fit="meet" />
                          </a>
                          <div className="cart-line-detail">
                            <small>{item.sku}</small>
                            <h3><a href={'/product/' + item.slug}>{item.name}</a></h3>
                            {unavailable ? <p>Out of stock. Remove this item to continue.</p> : <><PriceBreakdown priceCents={item.priceCents} originalPriceCents={item.originalPriceCents}/><p>Each</p></>}
                          </div>
                          <div className="cart-line-controls">
                            <label>
                              Quantity
                              <input type="number" min="1" max={max} disabled={unavailable} aria-label={'Quantity for ' + item.name} value={item.quantity} onChange={(event) => update(item.id, Math.max(1, Math.min(max, Number(event.target.value) || 1)))} />
                            </label>
                            <strong>{unavailable ? '—' : formatCents(item.priceCents * item.quantity)}</strong>
                            <button type="button" className="remove-item" aria-label={'Remove ' + item.name} onClick={() => update(item.id, 0)}>
                              <Trash2 size={15} /> Remove
                            </button>
                          </div>
                        </article>
                      );
                    })}
                  </div>
                  <a className="continue-shopping" href="/shop">← Continue shopping</a>
                </>
              )}
            </section>
            <aside className="commerce-summary">
              <h2>{checkout ? 'Your order' : 'Cart summary'}</h2>
              {checkout && (
                <div className="order-lines">
                  {items.map((item) => (
                    <div key={item.id}>
                      <span>
                        {item.name}
                        <small>Quantity: {item.quantity}{item.stockQuantity <= 0 ? ' · Out of stock' : ''}</small>
                      </span>
                      {item.stockQuantity <= 0 ? <strong>—</strong> : <PriceBreakdown priceCents={item.priceCents} originalPriceCents={item.originalPriceCents} quantity={item.quantity}/>}
                    </div>
                  ))}
                </div>
              )}
              <DiscountSummary lines={items.filter(item => item.stockQuantity > 0)}/>
              {checkout && <VoucherCheckout voucher={voucher} locked={submitting || Boolean(cardBody) || Boolean(confirm)}/>}
              {voucher.quote?.voucher && <p>Voucher discount: −{formatCents(voucher.quote.discountCents)}</p>}
              <dl>
                <div><dt>Subtotal</dt><dd>{formatCents(payableSubtotal)}</dd></div>
                {checkout && <div><dt>Tax ({taxPercentages || '0%'})</dt><dd>{formatCents(payableTax)}</dd></div>}
                {checkout && <div><dt>Delivery</dt><dd>{voucher.pending ? 'Checking…' : voucher.quote ? voucher.quote.deliveryCents === 0 ? 'FREE' : formatCents(voucher.quote.deliveryCents) : 'Unavailable'}</dd></div>}
                <div className="commerce-total"><dt>Total</dt><dd>{formatCents(payableTotal)} <small>CAD</small></dd></div>
              </dl>
              {checkout && <p className="commerce-muted">Subtotal excludes tax. Included tax is extracted from displayed prices; additional tax is added once.</p>}
              {checkout ? (
                <>
                  <div className="payment-choices">
                    <h3>Payment</h3>
                    <label><input type="radio" name="paymentMethod" value="cod" checked={paymentMethod === 'cod'} onChange={() => { setPaymentMethod('cod'); setCardBody(null); setEtransferDraft(null); setEtransferErrors({}); }} /> Store Pickup</label>
                    <label><input type="radio" name="paymentMethod" value="shipping" checked={paymentMethod === 'shipping'} onChange={() => { setPaymentMethod('shipping'); setCardBody(null); setEtransferDraft(null); setEtransferErrors({}); }} /> Shipping</label>
                    <label><input type="radio" name="paymentMethod" value="etransfer" checked={paymentMethod === 'etransfer'} onChange={() => { setPaymentMethod('etransfer'); setCardBody(null); }} /> E-Transfer{payments.etransfer ? '' : ' (not configured)'}</label>
                    <label><input type="radio" name="paymentMethod" value="card" checked={paymentMethod === 'card'} onChange={() => { setPaymentMethod('card'); setCardBody(null); setEtransferDraft(null); setEtransferErrors({}); }} /> Card{payments.card ? '' : ' (Stripe test keys required)'}</label>
                  </div>
                  {paymentMethod === 'etransfer' ? <EtransferCheckoutFields totalCents={payableTotal} defaultEmail={profile?.email ?? ''} errors={etransferErrors} /> : null}
                  {cardBody && payments.stripePublishableKey ? (
                    <CardPayment
                      publishableKey={payments.stripePublishableKey}
                      checkoutBody={cardBody}
                      onPaid={(orderNumber, accountUrl) => { retireCheckoutAttempt(); clear(); setCardBody(null); setSuccess({ orderNumber, method: 'card', accountUrl }); }}
                      onError={(code) => setProblem(checkoutErrorMessage(code))}
                    />
                  ) : null}
                  {paymentMethod === 'card' && cardBody ? null : (
                    <button className="button checkout-action" type="submit" disabled={submitting || count === 0 || voucher.pending || Boolean(voucher.error)}>
                      {submitting ? 'Placing order…' : 'Place order'} <ArrowRight size={18} />
                    </button>
                  )}
                  <a className="commerce-help" href={contact.phoneHref}>Questions? {contact.phone}</a>
                </>
              ) : (
                <>
                  <a className="button checkout-action" href="/checkout">Proceed to checkout <ArrowRight size={18} /></a>
                  <p className="commerce-muted">Review your details next. You can pay by cash on pickup, E-Transfer, or card.</p>
                </>
              )}
            </aside>
          </form>
        )}
      </main>
      <SiteFooter />
      <GuestAccountNotice url={success?.accountUrl ?? ""} />
      <CheckoutDialogs shipping={paymentMethod === 'shipping'}
        confirm={confirm}
        totalLabel={formatCents(payableTotal) + ' CAD'}
        continuing={submitting}
        success={success}
        problem={problem}
        loggedIn={Boolean(profile)}
        onCancel={() => { if (!submitting) setConfirm(null); }}
        onContinue={continueCheckout}
        onCloseProblem={() => setProblem(null)}
      />
    </>
  );
}
