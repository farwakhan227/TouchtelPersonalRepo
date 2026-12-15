const assert = require('node:assert/strict');
const { test } = require('node:test');
const { createLoader } = require('./loader.cjs');

const png = Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

test('E-Transfer amounts compare in cents and reject future payment times', () => {
  const fields = createLoader()('@/lib/payments/etransfer-fields');
  assert.equal(fields.parsePaymentAmountCents('129.99'), 12999);
  assert.equal(fields.parsePaymentAmountCents('$1,299.99'), 129999);
  assert.equal(fields.parsePaymentAmountCents('0.10'), 10);
  assert.equal(fields.parsePaymentAmountCents('0.1'), 10);
  assert.equal(fields.parsePaymentAmountCents('12.99'), 1299);
  assert.equal(fields.parsePaymentAmountCents('1.005'), null);
  assert.equal(fields.parsePaymentAmountCents('0'), null);
  assert.equal(fields.parsePaymentAmountCents('-1.00'), null);
  const now = Date.parse('2026-09-30T18:00:00Z');
  assert.equal(fields.parsePaymentMoment('2026-09-30T13:00', now) != null, true);
  assert.equal(fields.parsePaymentMoment('2026-09-30T15:00', now), null);
  assert.equal(fields.parsePaymentMoment('2099-01-01', now), null);
  assert.equal(fields.parsePaymentMoment('2020-01-02', now), '2020-01-02');
  const errors = fields.validateEtransferDraft({
    amount: '10.00',
    paidAt: '2099-01-01T00:00',
    email: 'not-an-email',
    proof: null,
    totalCents: 12999,
    now,
  });
  assert.match(errors.amount, /\$129\.99/);
  assert.match(errors.date, /future/);
  assert.match(errors.email, /email/i);
  assert.match(errors.proof, /Upload/);
});

test('checkout keeps COD on JSON and requires an exact E-Transfer amount', async () => {
  let created = 0;
  let loaded = 0;
  let stored = null;
  const load = createLoader({
    '@/lib/server/customer-auth': { getCurrentCustomer: async () => null },
    '@/lib/server/orders/checkout': {
      loadCheckout: async () => {
        loaded += 1;
        return { charges: { totalCents: 12999 }, checkout: { customerName: 'Ada Customer' } };
      },
      createOrder: async (body) => {
        created += 1;
        assert.notEqual(body.paymentMethod, 'card');
        return { orderNumber: 'TT-2026-000099', reused: false };
      },
    },
    '@/lib/server/payments/etransfer': {
      ORDER_ACCESS_COOKIE: 'order_access',
      grantOrderAccess: async () => null,
      rememberOrderAccess() {},
      storeCheckoutEtransfer: async (_orderNumber, prepared) => { stored = prepared; },
    },
  });
  const checkout = load('@/app/api/checkout/route');

  const cod = await checkout.POST(new Request('http://127.0.0.1/api/checkout', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ paymentMethod: 'cod', customerName: 'Ada Customer' }),
  }));
  assert.equal(cod.status, 200);
  assert.equal(created, 1);
  assert.equal(loaded, 0);
  assert.equal(stored, null);

  const jsonTransfer = await checkout.POST(new Request('http://127.0.0.1/api/checkout', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ paymentMethod: 'etransfer' }),
  }));
  assert.equal(jsonTransfer.status, 400);
  assert.equal((await jsonTransfer.json()).error, 'proof-type');
  assert.equal(created, 1);

  async function postTransfer(fields) {
    const form = new FormData();
    form.set('checkout', JSON.stringify({ paymentMethod: 'etransfer', customerName: 'Ada Customer' }));
    for (const [key, value] of Object.entries(fields)) form.set(key, value);
    return checkout.POST(new Request('http://0.0.0.0:3000/api/checkout', { method: 'POST', body: form }));
  }

  const base = {
    etransferPaidAt: '2020-01-15T12:00',
    etransferEmail: 'payer@example.test',
    etransferProof: new File([png], 'proof.png', { type: 'image/png' }),
  };
  for (const amount of ['10.00', '129.98', '130.00', '']) {
    const response = await postTransfer({ ...base, etransferAmount: amount });
    const body = await response.json();
    assert.equal(response.status, 400);
    assert.equal(body.error, 'etransfer-amount');
    assert.equal(body.totalCents, 12999);
  }
  assert.equal(created, 1);

  const badEmail = await postTransfer({ ...base, etransferAmount: '129.99', etransferEmail: 'not-an-email' });
  assert.equal((await badEmail.json()).error, 'etransfer-email');
  const future = await postTransfer({ ...base, etransferAmount: '129.99', etransferPaidAt: '2099-01-01T12:00' });
  assert.equal((await future.json()).error, 'etransfer-date');
  const missingProof = await postTransfer({ ...base, etransferAmount: '129.99', etransferProof: '' });
  assert.equal((await missingProof.json()).error, 'proof-type');
  assert.equal(created, 1);

  const accepted = await postTransfer({ ...base, etransferAmount: '129.99', etransferNote: 'Sent from my bank' });
  assert.equal(accepted.status, 200);
  assert.equal((await accepted.json()).orderNumber, 'TT-2026-000099');
  assert.equal(created, 2);
  assert.equal(stored.amountCents, 12999);
  assert.equal(stored.senderName, 'Ada Customer');
  assert.equal(stored.senderEmail, 'payer@example.test');
  assert.equal(stored.referenceNumber, '');
  assert.equal(stored.customerNote, 'Sent from my bank');
  assert.equal(stored.extension, 'png');
  assert.equal(stored.bytes.byteLength, png.byteLength);
});
