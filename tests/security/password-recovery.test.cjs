const assert = require('node:assert/strict');
const { test } = require('node:test');
const { createLoader } = require('./loader.cjs');

function fixture(result) {
  const calls = [];
  const load = createLoader({
    'next/server': {
      NextResponse: {
        json: (body, options) => ({ body, status: options?.status ?? 200, cookies: { set() {} } }),
      },
    },
    '@/lib/customer/messages': { customerErrorMessage: (code) => code || 'unavailable' },
    '@/lib/server/admin/rate-limit': {
      claimRateLimit: async () => 'claim',
      releaseRateLimit: async () => {},
      requestClientAddress: () => 'test',
    },
    '@/lib/server/customers/password-otp': {
      CUSTOMER_PASSWORD_PROOF_COOKIE: 'customer_password_proof',
      passwordProofCookieOptions: () => ({}),
      requestForgotCustomerPasswordOtp: async (email) => {
        calls.push(email);
        return result;
      },
    },
  });
  return {
    calls,
    run: () => load('@/app/api/customer/forgot-password/route').POST(new Request('https://example.test/api/customer/forgot-password', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ email: 'Customer@example.test' }),
    })),
  };
}

test('a known email requests a password code', async () => {
  const f = fixture({ status: 'sent' });
  const result = await f.run();
  assert.equal(result.status, 200);
  assert.equal(result.body.status, 'sent');
  assert.equal(f.calls[0], 'Customer@example.test');
});

test('local testing shows the code when email delivery is not configured', async () => {
  const result = await fixture({ status: 'not-configured', previewCode: '123456' }).run();
  assert.equal(result.status, 200);
  assert.equal(result.body.previewCode, '123456');
});

test('production without email delivery does not pretend a code was sent', async () => {
  const result = await fixture({ status: 'not-configured' }).run();
  assert.equal(result.status, 503);
  assert.equal(result.body.error, 'not-configured');
});

test('an unknown email is reported and no code is treated as sent', async () => {
  const result = await fixture({ status: 'unknown' }).run();
  assert.equal(result.status, 404);
  assert.equal(result.body.error, 'unknown-email');
});
