const assert = require('node:assert/strict');
const { test } = require('node:test');
const { createLoader } = require('./loader.cjs');
const { quoteOrderCharges } = createLoader()('@/lib/server/orders/pricing');

test('shipping threshold is inclusive and evaluated before tax', () => {
  assert.deepEqual(quoteOrderCharges(4999, 650, true), { deliveryCents: 1000, taxCents: 650, totalCents: 6649 });
  assert.equal(quoteOrderCharges(5000, 650, true).deliveryCents, 0);
  assert.equal(quoteOrderCharges(5001, 650, true).deliveryCents, 0);
});

test('pickup and disabled rules are free; custom settings apply to shipping', () => {
  const settings = { freeShippingThresholdCents: 7500, deliveryFeeCents: 1200, deliveryRuleEnabled: true };
  assert.equal(quoteOrderCharges(1000, 130, false, settings).deliveryCents, 0);
  assert.equal(quoteOrderCharges(7000, 910, true, settings).deliveryCents, 1200);
  assert.equal(quoteOrderCharges(7500, 975, true, settings).deliveryCents, 0);
  assert.equal(quoteOrderCharges(1000, 130, true, { ...settings, deliveryRuleEnabled: false }).deliveryCents, 0);
});

test('server quotes use configured fees and discounted pre-tax subtotal, ignoring client totals', async () => {
  const rows = [{ id: 'delivery-product', published: true, archivedAt: null, stockQuantity: 5, priceCents: 4999, taxRate: 1300, taxIncluded: false }];
  const settings = { freeShippingThresholdCents: 5000, deliveryFeeCents: 1000, deliveryRuleEnabled: true };
  const load = createLoader({ '@/db': { getDb: () => ({ select: () => ({ from: () => ({ where: async () => rows }) }) }) },
    '@/lib/server/catalog/settings': { deliverySettings: async () => settings },
    '@/lib/server/vouchers': { normalizeVoucherCode: code => code, findVoucher: async () => ({ code: 'TEST', percent: 10, applicability: 'stacking' }) } });
  const { quoteVoucherCheckout, loadCheckout } = load('@/lib/server/orders/checkout');
  const body = { items: [{ id: rows[0].id, quantity: 1, priceCents: 1 }], fulfillment: 'shipping', deliveryCents: 0, totalCents: 1 };
  assert.equal((await quoteVoucherCheckout(body)).deliveryCents, 1000);
  const input = { ...body, customerName: 'Delivery Customer', email: 'delivery@example.com', phone: '4165550100', addressLine1: '123 Main Street', city: 'Toronto', region: 'ON', postalCode: 'M5V 2T6', country: 'Canada', paymentMethod: 'cod', checkoutKey: require('node:crypto').randomUUID() };
  const checkout = await loadCheckout(input);
  assert.equal(checkout.charges.deliveryCents, 1000);
  assert.equal(checkout.charges.taxCents, 650);
  assert.equal(checkout.charges.totalCents, 6649);
  assert.equal((await loadCheckout({ ...input, fulfillment: 'pickup' })).charges.deliveryCents, 0);
  rows[0].priceCents = 5000;
  assert.equal((await quoteVoucherCheckout(body)).deliveryCents, 0);
  const discounted = await quoteVoucherCheckout({ ...body, voucherCode: 'TEST' });
  assert.equal(discounted.subtotalCents, 4500);
  assert.equal(discounted.deliveryCents, 1000);
  settings.deliveryRuleEnabled = false;
  assert.equal((await quoteVoucherCheckout({ ...body, voucherCode: 'TEST' })).deliveryCents, 0);
});
