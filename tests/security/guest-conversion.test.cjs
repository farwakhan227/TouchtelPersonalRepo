const assert = require('node:assert/strict');
const { test } = require('node:test');
const { createLoader } = require('./loader.cjs');

function conversionFixture(existing = false, race = false) {
  let customer = existing ? { id: 'existing', active: true } : null;
  const calls = { links: [], attachments: [], cookies: [], inserts: 0 };
  const resource = { id: 'new-resource', customerId: null, email: 'Guest@Example.test', name: 'Guest', phone: '4165550199' };
  const schema = { customers: { email: 'email', id: 'customer' }, orders: { id: 'order', orderNumber: 'number', customerId: 'owner' }, repairBookings: { id: 'repair', repairNumber: 'number', customerId: 'owner' } };
  const db = {
    select: () => ({ from: table => ({ where: () => ({ limit: async () => table === schema.customers ? (customer ? [customer] : []) : [resource] }) }) }),
    insert: () => ({ values: async data => { calls.inserts++; customer = { ...data, active: true }; if (race) { customer.id = 'race-winner'; throw new Error('unique'); } } }),
    update: () => ({ set: data => ({ where: async predicate => calls.attachments.push({ data, predicate }) }) }),
  };
  const load = createLoader({
    '@/db': { getDb: () => db }, '@/db/schema': schema,
    'drizzle-orm': { eq: (a,b) => ['eq',a,b], isNull: a => ['null',a], and: (...args) => args },
    '@/lib/server/password': { hashPassword: async () => 'unguessable-password-hash' },
    '@/lib/server/customer-auth': { customerSessionCookieOptions: maxAge => ({ maxAge }) },
    '@/lib/server/customers/guest-account-link': {
      issueGuestAccountLink: async (customer) => {
        calls.links.push(customer);
        return 'https://example.test/account/activate?token=acct.test';
      },
    },
  });
  return { calls, run: kind => load('@/lib/server/customers/guest-conversion').convertGuest(kind, 'NEW', { cookies: { set: (...args) => calls.cookies.push(args) } }, new Request('https://example.test/api/checkout')) };
}

test('new guest gets one account and a verification link, without signing in', async () => {
  const f = conversionFixture();
  const result = await f.run('order');
  assert.equal(f.calls.inserts, 1);
  assert.equal(f.calls.links.length, 1);
  assert.equal(result.accountUrl, 'https://example.test/account/activate?token=acct.test');
  assert.equal(f.calls.cookies.some((cookie) => cookie[0] === 'customer_guest_session' || cookie[0] === 'customer_session' || cookie[0] === 'customer_account_claim'), false);
  assert.deepEqual(f.calls.attachments[0].predicate, [['eq','order','new-resource'],['null','owner']]);
});
test('existing email attaches only new repair and does not sign in', async () => {
  const f = conversionFixture(true);
  const result = await f.run('repair');
  assert.equal(f.calls.inserts, 0);
  assert.equal(f.calls.links.length, 0);
  assert.equal(result.accountUrl, undefined);
  assert.equal(f.calls.cookies.some((cookie) => cookie[0] === 'customer_session' || cookie[0] === 'customer_guest_session'), false);
  assert.deepEqual(f.calls.attachments[0].predicate, [['eq','repair','new-resource'],['null','owner']]);
});
test('unique-email race reuses winning account without automatic login', async () => {
  const f = conversionFixture(false, true);
  const result = await f.run('order');
  assert.equal(f.calls.links.length, 0);
  assert.equal(result.accountUrl, undefined);
  assert.equal(f.calls.attachments[0].data.customerId, 'race-winner');
});

function authFixture(verified, full = false, movedGuestToken = false) {
  const hashes = [];
  const jar = { get: key => (key === (full ? 'customer_session' : 'customer_guest_session') ? { value: 'token' } : undefined) };
  const row = { id: 'customer', name: 'Guest', email: 'guest@example.test', phone: null, active: true, expiresAt: '2999-01-01', emailVerifiedAt: verified ? '2026-01-01' : null };
  const db = { select: () => ({ from: () => ({ innerJoin: () => ({ where: () => ({ limit: async () => movedGuestToken ? [] : [row] }) }) }) }) };
  const load = createLoader({ '@/db': { getDb: () => db }, 'next/headers': { cookies: async () => jar }, '@/lib/server/session': { hashSessionToken: async token => { hashes.push(token); return token; } } });
  return { hashes, run: () => load('@/lib/server/customer-auth').getCurrentCustomer() };
}
test('unverified guest session blocks profile and old order/repair history authorization', async () => {
  const f = authFixture(false); assert.equal(await f.run(), null); assert.deepEqual(f.hashes, ['guest:token']);
});
test('verified guest session gets normal account authorization', async () => {
  assert.equal((await authFixture(true).run()).id, 'customer');
});
test('existing logged-in user remains authorized', async () => {
  assert.equal((await authFixture(false, true).run()).id, 'customer');
});
test('moving restricted token to normal cookie cannot authorize old history', async () => {
  const f = authFixture(false, true, true); assert.equal(await f.run(), null); assert.deepEqual(f.hashes, ['token']);
});
