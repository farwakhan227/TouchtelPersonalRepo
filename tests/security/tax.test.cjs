const assert = require('node:assert/strict');
const { test } = require('node:test');
const { createLoader } = require('./loader.cjs');
const { parseTaxRate, priceWithTax, taxTotals, cardPaymentTaxInfo } = createLoader()('@/lib/catalog/tax');
test('tax uses integer cents for exclusive, inclusive, mixed and fractional rates', () => {
  assert.deepEqual(priceWithTax(10000, 1300, false), { subtotalCents: 10000, taxCents: 1300, totalCents: 11300 });
  assert.deepEqual(priceWithTax(10000, 1300, true), { subtotalCents: 8850, taxCents: 1150, totalCents: 10000 });
  assert.deepEqual(taxTotals([{ priceCents: 10000, quantity: 1, taxRate: 1300, taxIncluded: true }, { priceCents: 10000, quantity: 2, taxRate: 1300 }]), { subtotalCents: 28850, taxCents: 3750, totalCents: 32600 });
  assert.equal(priceWithTax(1, 5000, false).taxCents, 1);
  assert.equal(priceWithTax(100, 10000, true).taxCents, 50);
  assert.equal(priceWithTax(999, 0, true).totalCents, 999);
  assert.equal(parseTaxRate('13.25'), 1325);
  for (const rate of ['-1', '100.01', '13.001', '', 'NaN']) assert.throws(() => parseTaxRate(rate));
  assert.throws(() => priceWithTax(Number.MAX_SAFE_INTEGER, 10000));
  assert.deepEqual(cardPaymentTaxInfo(5000, 1300), { amountCents: 5000, taxCents: 575, preTaxCents: 4425 });
  assert.deepEqual(cardPaymentTaxInfo(5000, 0), { amountCents: 5000, taxCents: 0, preTaxCents: 5000 });
});

test('server quotes database tax settings and ignores client prices and tax', async () => {
  const rows = [{ id: 'tax-product', published: true, archivedAt: null, stockQuantity: 5, priceCents: 10000, taxRate: 1300, taxIncluded: true }];
  const load = createLoader({ '@/db': { getDb: () => ({ select: () => ({ from: () => ({ where: async () => rows }) }) }) },
    '@/lib/server/catalog/settings': { deliverySettings: async () => ({ freeShippingThresholdCents: 5000, deliveryFeeCents: 1000, deliveryRuleEnabled: true }) } });
  const { loadCheckout } = load('@/lib/server/orders/checkout');
  const input = { customerName: 'Tax Customer', email: 'tax@example.com', phone: '4165550100', addressLine1: '123 Main Street', city: 'Toronto', region: 'ON', postalCode: 'M5V 2T6', country: 'Canada', paymentMethod: 'cod', checkoutKey: require('node:crypto').randomUUID(), items: [{ id: 'tax-product', quantity: 1, priceCents: 1, taxRate: 0, taxIncluded: false }] };
  const included = await loadCheckout(input);
  assert.equal(included.subtotalCents, 8850);
  assert.equal(included.charges.taxCents, 1150);
  assert.equal(included.charges.totalCents, 10000);
  rows[0].taxIncluded = false;
  const extra = await loadCheckout(input);
  assert.equal(extra.subtotalCents, 10000);
  assert.equal(extra.charges.taxCents, 1300);
  assert.equal(extra.charges.totalCents, 11300);
});
