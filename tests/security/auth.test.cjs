const assert = require('node:assert/strict');
const { test, after } = require('node:test');
const { randomInt, randomUUID } = require('node:crypto');
const mysql = require('mysql2/promise');
const { drizzle } = require('drizzle-orm/mysql2');
const { createLoader } = require('./loader.cjs');
const {
  closeTrackedPools,
  deleteFixture,
  endPool,
  fixtureOrderNumber,
  migrationStatements,
  poolOptions,
  skipReason,
  trackPool,
} = require('./mysql.cjs');

const skip = skipReason();
const PASS_A = 'Phase5-Auth-Pass-A';
const PASS_B = 'Phase5-Auth-Pass-B';
const PASS_C = 'Phase5-Auth-Pass-C';
const APP = 'http://auth.example.test';

after(async () => {
  await closeTrackedPools();
});

function withEnv(values, fn) {
  const previous = new Map();
  for (const [key, value] of Object.entries(values)) {
    previous.set(key, process.env[key]);
    if (value == null) delete process.env[key];
    else process.env[key] = value;
  }
  return Promise.resolve()
    .then(fn)
    .finally(() => {
      for (const [key, value] of previous) {
        if (value == null) delete process.env[key];
        else process.env[key] = value;
      }
    });
}

function tokenFrom(path, name) {
  const url = new URL(path, APP);
  const token = url.searchParams.get(name);
  assert.ok(token);
  return token;
}

function setCookieLines(response) {
  return typeof response.headers.getSetCookie === 'function' ? response.headers.getSetCookie() : [];
}

function cookieLine(response, name) {
  return setCookieLines(response).find((line) => line.startsWith(`${name}=`));
}

function assertSessionCookie(line, maxAge) {
  assert.ok(line);
  assert.match(line, /HttpOnly/i);
  assert.match(line, /SameSite=Lax/i);
  assert.match(line, /Path=\//i);
  assert.match(line, new RegExp(`Max-Age=${maxAge}`, 'i'));
  if (process.env.NODE_ENV === 'production') assert.match(line, /Secure/i);
  else assert.doesNotMatch(line, /Secure/i);
}

function applySetCookie(response, jar) {
  for (const line of setCookieLines(response)) {
    const [pair, ...attrs] = line.split(';').map((part) => part.trim());
    const eq = pair.indexOf('=');
    const name = pair.slice(0, eq);
    const value = decodeURIComponent(pair.slice(eq + 1));
    const cleared = attrs.some((attr) => attr.toLowerCase() === 'max-age=0');
    if (cleared || value === '') jar.delete(name);
    else jar.set(name, value);
  }
}

function useCookies(jar, values) {
  jar.clear();
  for (const [name, value] of Object.entries(values)) jar.set(name, value);
}

test('authentication, sessions, and canonical public URLs', async (t) => {
  await t.test('APP_URL is the only origin used for public links', async () => {
    const load = createLoader({});
    const urls = load('@/lib/server/public-url');
    const internal = new Request('http://internal.proxy:3000/api/customer/verify-email');

    await withEnv({ APP_URL: APP, NODE_ENV: 'development' }, async () => {
      assert.equal(urls.publicOrigin(internal), APP);
      assert.equal(urls.publicUrl('/verify-email', internal), `${APP}/verify-email`);
      assert.equal(urls.configuredAppOrigin(), APP);
    });

    await withEnv({ APP_URL: 'https://www.touchtel.ca/ignored?x=1', NODE_ENV: 'production' }, async () => {
      assert.equal(urls.publicOrigin(internal), 'https://www.touchtel.ca');
    });

    await withEnv({ APP_URL: null, NODE_ENV: 'development' }, async () => {
      assert.equal(urls.publicOrigin(internal), 'http://internal.proxy:3000');
    });

    await withEnv({ APP_URL: null, NODE_ENV: 'production' }, async () => {
      assert.throws(() => urls.publicOrigin(internal), /APP_URL is required/);
    });

    for (const value of ['http://localhost:3000', 'not a url', 'javascript:alert(1)', 'https://user:pass@www.touchtel.ca', 'file:///tmp/app']) {
      await withEnv({ APP_URL: value, NODE_ENV: 'production' }, async () => {
        assert.throws(() => urls.configuredAppOrigin(), /APP_URL/);
      });
    }

    await withEnv({ APP_URL: APP, NODE_ENV: 'development' }, async () => {
      assert.throws(() => urls.publicUrl('https://evil.test/phish', internal), /APP_URL is invalid/);
      assert.throws(() => urls.publicUrl('//evil.test/phish', internal), /APP_URL is invalid/);
    });
  });

  await t.test('Google start uses APP_URL and does not complete a login without Google', async () => {
    const load = createLoader({
      '@/db': { getDb() { throw new Error('database was not needed'); } },
      'next/headers': { cookies: async () => ({ get: () => undefined }) },
    });
    const route = load('@/app/api/customer/google/route');

    await withEnv({ APP_URL: APP, GOOGLE_CLIENT_ID: null, GOOGLE_CLIENT_SECRET: null, NODE_ENV: 'development' }, async () => {
      const response = await route.GET(new Request('http://internal.proxy:3000/api/customer/google'));
      assert.equal(response.status, 303);
      assert.match(response.headers.get('location') ?? '', /\/login\?error=google-unavailable$/);
    });

    await withEnv({
      APP_URL: 'http://localhost:3000',
      GOOGLE_CLIENT_ID: 'phase5-client',
      GOOGLE_CLIENT_SECRET: 'phase5-secret',
      NODE_ENV: 'production',
    }, async () => {
      await assert.rejects(
        route.GET(new Request('http://internal.proxy:3000/api/customer/google')),
        /APP_URL must use https in production/,
      );
    });

    await withEnv({
      APP_URL: APP,
      GOOGLE_CLIENT_ID: 'phase5-client',
      GOOGLE_CLIENT_SECRET: 'phase5-secret',
      NODE_ENV: 'development',
    }, async () => {
      const response = await route.GET(new Request('http://internal.proxy:3000/api/customer/google?next=/account'));
      assert.equal(response.status, 302);
      const location = new URL(response.headers.get('location'));
      assert.equal(location.origin, 'https://accounts.google.com');
      assert.equal(location.searchParams.get('redirect_uri'), `${APP}/api/customer/google/callback`);
      assert.equal(location.searchParams.get('code_challenge_method'), 'S256');
      assert.equal(location.searchParams.get('client_id'), 'phase5-client');
      assert.equal(location.searchParams.has('client_secret'), false);
      for (const name of ['customer_oauth_state', 'customer_oauth_verifier', 'customer_oauth_next']) {
        assertSessionCookie(cookieLine(response, name), 600);
      }
    });
  });

  await t.test('session cookies are HttpOnly, Lax, and Secure only in production', async () => {
    const load = createLoader({});
    const session = load('@/lib/server/session');
    await withEnv({ NODE_ENV: 'development' }, async () => {
      const base = session.sessionCookieBase();
      assert.equal(base.httpOnly, true);
      assert.equal(base.secure, false);
      assert.equal(base.sameSite, 'lax');
      assert.equal(base.path, '/');
    });
    await withEnv({ NODE_ENV: 'production' }, async () => {
      assert.equal(session.sessionCookieBase().secure, true);
    });
  });

  await t.test('customer, admin, token, and guest flows on MySQL', { skip }, async (t) => {
    const run = randomUUID();
    const ids = {
      ownerId: `owner-${run}`,
      adminId: `admin-${run}`,
      staffId: `staff-${run}`,
      orderA: `oa-${run}`,
      orderB: `ob-${run}`,
      repairA: `ra-${run}`,
      repairB: `rb-${run}`,
      orderNumberA: fixtureOrderNumber(2096),
      orderNumberB: fixtureOrderNumber(2096),
      repairNumberA: `TT-R-2096-${String(randomInt(1, 1000000)).padStart(6, '0')}`,
      repairNumberB: `TT-R-2095-${String(randomInt(1, 1000000)).padStart(6, '0')}`,
    };
    if (ids.orderNumberB === ids.orderNumberA) ids.orderNumberB = fixtureOrderNumber(2095);
    const customerEmail = `customer-${run}@example.test`;
    const secondEmail = `second-${run}@example.test`;
    const acceptedEmail = `staff-accept-${run}@example.test`;
    const resentEmail = `staff-resend-${run}@example.test`;
    const revokedEmail = `staff-revoke-${run}@example.test`;
    const extraAdminIds = [];
    const ratePairs = [
      ['customer-login', `203.0.113.21|${customerEmail}`],
      ['customer-login-ip', '203.0.113.21'],
    ];
    const jar = new Map();
    const pool = trackPool(mysql.createPool(poolOptions()));
    let database;
    const load = createLoader({
      '@/db': { getDb: () => database },
      'next/headers': {
        cookies: async () => ({ get: (name) => (jar.has(name) ? { value: jar.get(name) } : undefined) }),
      },
    });
    const schema = load('@/db/schema');
    database = drizzle(pool, { schema, mode: 'default' });
    const connection = await pool.getConnection();

    async function cleanup() {
      const session = load('@/lib/server/session');
      const hashes = [];
      for (const [action, subject] of ratePairs) {
        hashes.push(await session.hashSessionToken(`${action}:${String(subject).trim().toLowerCase()}`));
      }
      if (hashes.length) {
        await connection.query(
          `DELETE FROM admin_rate_limits WHERE subject_hash IN (${hashes.map(() => '?').join(', ')})`,
          hashes,
        );
      }
      await connection.query('DELETE FROM repair_access_grants WHERE repair_id IN (?, ?)', [ids.repairA, ids.repairB]);
      await connection.query('DELETE FROM repair_status_history WHERE repair_id IN (?, ?)', [ids.repairA, ids.repairB]);
      await connection.query('DELETE FROM repair_bookings WHERE id IN (?, ?)', [ids.repairA, ids.repairB]);
      await deleteFixture(connection, {
        orderIds: [ids.orderA, ids.orderB],
        customerIds: [],
        adminIds: [ids.ownerId, ids.adminId, ids.staffId, ...extraAdminIds],
        emails: [customerEmail, secondEmail, acceptedEmail, resentEmail, revokedEmail],
      });
      const [customers] = await connection.query('SELECT id FROM customers WHERE email IN (?, ?, ?, ?, ?)', [
        customerEmail,
        secondEmail,
        acceptedEmail,
        resentEmail,
        revokedEmail,
      ]);
      await deleteFixture(connection, { customerIds: customers.map((row) => row.id) });
    }

    t.after(async () => {
      try {
        await cleanup();
      } finally {
        connection.release();
        await endPool(pool);
      }
    });

    const [tables] = await connection.query("SHOW TABLES LIKE 'admins'");
    if (!tables.length) {
      for (const statement of migrationStatements()) await connection.query(statement);
    }
    await cleanup();

    await withEnv({
      APP_URL: APP,
      RESEND_API_KEY: null,
      EMAIL_FROM: null,
      NODE_ENV: process.env.NODE_ENV === 'production' ? 'development' : process.env.NODE_ENV,
    }, async () => {
      const passwords = load('@/lib/server/password');
      const stored = await passwords.hashPassword(PASS_A);
      assert.match(stored, /^pbkdf2\$210000\$[^$]+\$[^$]+$/);
      assert.equal(await passwords.verifyPassword(PASS_A, stored), true);
      assert.equal(await passwords.verifyPassword('wrong-password', stored), false);

      const now = new Date().toISOString();
      for (const [id, role, email] of [
        [ids.ownerId, 'owner', `owner-${run}@example.test`],
        [ids.adminId, 'admin', `admin-${run}@example.test`],
        [ids.staffId, 'staff', `staff-${run}@example.test`],
      ]) {
        await connection.query(
          'INSERT INTO admins (id, name, email, password_hash, role, active, created_at, updated_at) VALUES (?, ?, ?, ?, ?, 1, ?, ?)',
          [id, role, email, stored, role, now, now],
        );
      }

      const register = load('@/lib/server/customers/profile').registerCustomer;
      const customer = await register({
        name: 'Auth Customer',
        email: customerEmail,
        phone: '4165550100',
        password: PASS_A,
        confirmPassword: PASS_A,
      });
      await assert.rejects(
        register({ name: 'Auth Customer', email: customerEmail, phone: '4165550100', password: PASS_A, confirmPassword: PASS_A }),
        (error) => error.code === 'email-taken',
      );

      const customerAuth = load('@/lib/server/customer-auth');
      const login = load('@/app/api/customer/login/route');
      const logout = load('@/app/api/customer/logout/route');
      let response = await login.POST(new Request('http://internal.proxy:3000/api/customer/login', {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'x-real-ip': '203.0.113.21' },
        body: JSON.stringify({ email: customerEmail, password: PASS_A }),
      }));
      assert.equal(response.status, 200);
      assertSessionCookie(cookieLine(response, 'customer_session'), 604800);
      assert.equal(cookieLine(response, 'admin_session'), undefined);
      applySetCookie(response, jar);
      const customerToken = jar.get('customer_session');
      const [sessionRows] = await connection.query('SELECT token_hash FROM customer_sessions WHERE customer_id = ?', [customer.id]);
      assert.equal(sessionRows.length, 1);
      assert.match(sessionRows[0].token_hash, /^[a-f0-9]{64}$/);
      assert.notEqual(sessionRows[0].token_hash, customerToken);

      const profile = await load('@/lib/server/customers/profile').getCustomerProfile();
      assert.equal(profile.email, customerEmail);
      assert.equal(await load('@/lib/server/admin-auth').getCurrentAdmin(), null);

      response = await login.POST(new Request('http://internal.proxy:3000/api/customer/login', {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'x-real-ip': '203.0.113.21' },
        body: JSON.stringify({ email: customerEmail, password: 'not-the-password' }),
      }));
      assert.equal(response.status, 401);
      assert.equal((await response.json()).error, 'wrong-password');
      const unknown = await customerAuth.authenticateCustomer(`missing-${run}@example.test`, PASS_A);
      assert.equal(unknown, 'unknown-email');

      response = await logout.POST(new Request('http://internal.proxy:3000/api/customer/logout', { method: 'POST' }));
      assert.equal(response.status, 303);
      applySetCookie(response, jar);
      assert.equal(await customerAuth.getCurrentCustomer(), null);
      const [afterLogout] = await connection.query('SELECT id FROM customer_sessions WHERE customer_id = ?', [customer.id]);
      assert.equal(afterLogout.length, 0);

      response = await login.POST(new Request('http://internal.proxy:3000/api/customer/login', {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'x-real-ip': '203.0.113.21' },
        body: JSON.stringify({ email: customerEmail, password: PASS_A }),
      }));
      applySetCookie(response, jar);
      assert.equal((await customerAuth.getCurrentCustomer()).id, customer.id);

      jar.set('customer_session', 'not-a-valid-session');
      assert.equal(await customerAuth.getCurrentCustomer(), null);
      applySetCookie(response, jar);
      await connection.query('UPDATE customer_sessions SET expires_at = ? WHERE customer_id = ?', ['2000-01-01T00:00:00.000Z', customer.id]);
      assert.equal(await customerAuth.getCurrentCustomer(), null);
      const [expiredGone] = await connection.query('SELECT id FROM customer_sessions WHERE customer_id = ?', [customer.id]);
      assert.equal(expiredGone.length, 0);

      response = await login.POST(new Request('http://internal.proxy:3000/api/customer/login', {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'x-real-ip': '203.0.113.21' },
        body: JSON.stringify({ email: customerEmail, password: PASS_A }),
      }));
      applySetCookie(response, jar);
      const liveCustomerToken = jar.get('customer_session');
      const verification = load('@/lib/server/customers/verification');
      const preview = await verification.requestEmailVerification(customer.id, load('@/lib/server/public-url').publicOrigin());
      assert.equal(preview.status, 'not-configured');
      assert.match(preview.previewUrl, new RegExp(`^${APP}/verify-email\\?token=`));
      assert.doesNotMatch(preview.previewUrl, /internal\.proxy/);
      const verifyToken = tokenFrom(preview.previewUrl, 'token');
      const [verifyRows] = await connection.query('SELECT token_hash FROM customer_email_verifications WHERE customer_id = ? AND used_at IS NULL', [customer.id]);
      assert.notEqual(verifyRows[0].token_hash, verifyToken);
      const raced = await Promise.all([
        verification.consumeEmailVerification(verifyToken),
        verification.consumeEmailVerification(verifyToken),
      ]);
      assert.deepEqual(raced.slice().sort(), ['used', 'verified']);
      assert.equal(await verification.consumeEmailVerification(verifyToken), 'used');

      const second = await register({
        name: 'Second Customer',
        email: secondEmail,
        phone: '4165550101',
        password: PASS_A,
        confirmPassword: PASS_A,
      });
      await withEnv({ NODE_ENV: 'production', APP_URL: 'https://www.touchtel.ca' }, async () => {
        const hidden = await verification.requestEmailVerification(second.id, 'https://www.touchtel.ca');
        assert.equal(hidden.status, 'not-configured');
        assert.equal(hidden.previewUrl, undefined);
      });
      assert.equal(await verification.consumeEmailVerification('not-a-token'), 'invalid');

      ratePairs.push(
        ['customer-password-otp', customer.id],
        ['customer-password-otp-ip', '203.0.113.21'],
        ['customer-password-verify', `203.0.113.21|${customer.id}`],
      );
      const passwordOtp = load('@/lib/server/customers/password-otp');
      await withEnv({ NODE_ENV: 'production', RESEND_API_KEY: null, EMAIL_FROM: null }, async () => {
        const hidden = await passwordOtp.requestPasswordChangeOtp(customer.id);
        assert.equal(hidden.status, 'not-configured');
        assert.equal(hidden.previewCode, undefined);
      });
      const passwordPreview = await passwordOtp.requestPasswordChangeOtp(customer.id);
      assert.equal(passwordPreview.status, 'not-configured');
      assert.match(passwordPreview.previewCode, /^\d{6}$/);
      const [otpRows] = await connection.query('SELECT code_hash FROM customer_password_otps WHERE customer_id = ? AND used_at IS NULL', [customer.id]);
      assert.notEqual(otpRows[0].code_hash, passwordPreview.previewCode);
      assert.equal((await passwordOtp.verifyPasswordChangeOtp(customer.id, '000000')).status, 'invalid');
      const verifiedOtp = await passwordOtp.verifyPasswordChangeOtp(customer.id, passwordPreview.previewCode);
      assert.equal(verifiedOtp.status, 'verified');
      await assert.rejects(
        () => passwordOtp.changeCustomerPassword({
          customerId: customer.id,
          proof: verifiedOtp.proof,
          password: PASS_B,
          confirmPassword: 'not-the-same',
        }),
        (error) => error.code === 'password-mismatch',
      );
      await passwordOtp.changeCustomerPassword({
        customerId: customer.id,
        proof: verifiedOtp.proof,
        password: PASS_B,
        confirmPassword: PASS_B,
      });
      const [changed] = await connection.query('SELECT password_hash, email_verified_at FROM customers WHERE id = ?', [customer.id]);
      assert.equal(await load('@/lib/server/password').verifyPassword(PASS_B, changed[0].password_hash), true);
      assert.ok(changed[0].email_verified_at);
      await assert.rejects(
        () => passwordOtp.changeCustomerPassword({
          customerId: customer.id,
          proof: verifiedOtp.proof,
          password: PASS_C,
          confirmPassword: PASS_C,
        }),
        (error) => error.code === 'proof-required',
      );

      const adminAuth = load('@/lib/server/admin-auth');
      const adminLogin = load('@/app/api/admin/login/route');
      const adminLogout = load('@/app/api/admin/logout/route');
      const ownerEmail = `owner-${run}@example.test`;
      ratePairs.push(['login', ownerEmail], ['login', `missing-admin-${run}@example.test`]);
      response = await adminLogin.POST(new Request('http://internal.proxy:3000/api/admin/login', {
        method: 'POST',
        body: form({ email: ownerEmail, password: PASS_A }),
      }));
      assert.equal(response.status, 303);
      assert.match(response.headers.get('location') ?? '', /\/admin$/);
      assertSessionCookie(cookieLine(response, 'admin_session'), 604800);
      assert.equal(cookieLine(response, 'customer_session'), undefined);
      applySetCookie(response, jar);
      const ownerToken = jar.get('admin_session');
      useCookies(jar, { admin_session: ownerToken });
      const [adminSessions] = await connection.query('SELECT token_hash FROM admin_sessions WHERE admin_id = ?', [ids.ownerId]);
      assert.notEqual(adminSessions[0].token_hash, ownerToken);
      assert.match(adminSessions[0].token_hash, /^[a-f0-9]{64}$/);
      const owner = await adminAuth.getCurrentAdmin();
      assert.equal(owner.role, 'owner');
      assert.equal(await customerAuth.getCurrentCustomer(), null);

      const missingAdmin = await adminAuth.authenticateAdmin(`missing-admin-${run}@example.test`, PASS_A);
      const wrongAdmin = await adminAuth.authenticateAdmin(ownerEmail, 'not-the-password');
      assert.equal(missingAdmin, null);
      assert.equal(wrongAdmin, null);

      response = await adminLogout.POST(new Request('http://internal.proxy:3000/api/admin/logout', { method: 'POST' }));
      applySetCookie(response, jar);
      assert.equal(await adminAuth.getCurrentAdmin(), null);
      response = await adminLogin.POST(new Request('http://internal.proxy:3000/api/admin/login', {
        method: 'POST',
        body: form({ email: ownerEmail, password: PASS_A }),
      }));
      applySetCookie(response, jar);
      const current = await adminAuth.getCurrentAdmin();
      const otherToken = await adminAuth.createAdminSession(ids.ownerId);
      const account = load('@/lib/server/admin/account');
      await account.changeAdminPassword(current, PASS_A, PASS_B, PASS_B);
      useCookies(jar, { admin_session: otherToken });
      assert.equal(await adminAuth.getCurrentAdmin(), null);
      useCookies(jar, { admin_session: jarCurrent(response) });
      assert.equal((await adminAuth.getCurrentAdmin()).id, ids.ownerId);

      ratePairs.push(
        ['admin-password-otp', ids.ownerId],
        ['admin-password-otp-ip', 'unknown'],
        ['admin-password-verify', `unknown|${ids.ownerId}`],
      );
      const adminOtp = load('@/lib/server/admin/password-otp');
      await withEnv({ NODE_ENV: 'production', RESEND_API_KEY: null, EMAIL_FROM: null }, async () => {
        const hidden = await adminOtp.requestAdminPasswordOtp(ids.ownerId);
        assert.equal(hidden.status, 'not-configured');
        assert.equal(hidden.previewCode, undefined);
      });
      const adminPreview = await adminOtp.requestAdminPasswordOtp(ids.ownerId);
      assert.equal(adminPreview.status, 'not-configured');
      assert.match(adminPreview.previewCode, /^\d{6}$/);
      const [adminOtpRows] = await connection.query('SELECT code_hash FROM admin_password_otps WHERE admin_id = ? AND used_at IS NULL', [ids.ownerId]);
      assert.notEqual(adminOtpRows[0].code_hash, adminPreview.previewCode);
      assert.equal((await adminOtp.verifyAdminPasswordOtp(ids.ownerId, '000000')).status, 'invalid');
      const verifiedAdminOtp = await adminOtp.verifyAdminPasswordOtp(ids.ownerId, adminPreview.previewCode);
      assert.equal(verifiedAdminOtp.status, 'verified');
      const adminPassD = 'Phase5-Auth-Pass-D';
      await assert.rejects(
        () => adminOtp.changeAdminPasswordWithOtp({
          adminId: ids.ownerId,
          sessionId: current.sessionId,
          proof: verifiedAdminOtp.proof,
          password: adminPassD,
          confirmPassword: PASS_B,
        }),
        (error) => error.code === 'password-mismatch',
      );
      await assert.rejects(
        () => adminOtp.changeAdminPasswordWithOtp({
          adminId: ids.ownerId,
          sessionId: current.sessionId,
          proof: verifiedAdminOtp.proof,
          password: PASS_B,
          confirmPassword: PASS_B,
        }),
        (error) => error.code === 'password-same',
      );
      const otpOther = await adminAuth.createAdminSession(ids.ownerId);
      await adminOtp.changeAdminPasswordWithOtp({
        adminId: ids.ownerId,
        sessionId: current.sessionId,
        proof: verifiedAdminOtp.proof,
        password: adminPassD,
        confirmPassword: adminPassD,
      });
      await assert.rejects(
        () => adminOtp.changeAdminPasswordWithOtp({
          adminId: ids.ownerId,
          sessionId: current.sessionId,
          proof: verifiedAdminOtp.proof,
          password: PASS_C,
          confirmPassword: PASS_C,
        }),
        (error) => error.code === 'proof-required',
      );
      useCookies(jar, { admin_session: otpOther });
      assert.equal(await adminAuth.getCurrentAdmin(), null);
      useCookies(jar, { admin_session: jarCurrent(response) });
      assert.equal((await adminAuth.getCurrentAdmin()).id, ids.ownerId);

      ratePairs.push(['forgot-password', ownerEmail], ['forgot-password', `missing-admin-${run}@example.test`]);
      const resetPreview = await account.requestAdminPasswordReset(ownerEmail, load('@/lib/server/public-url').publicOrigin());
      assert.match(resetPreview, /^\/admin\/reset-password\?token=/);
      const resetToken = tokenFrom(resetPreview, 'token');
      const [resetRows] = await connection.query(
        'SELECT token_hash FROM admin_password_reset_tokens WHERE admin_id = ? AND used_at IS NULL',
        [ids.ownerId],
      );
      assert.notEqual(resetRows[0].token_hash, resetToken);
      assert.equal(await account.requestAdminPasswordReset(`missing-admin-${run}@example.test`, APP), null);
      ratePairs.push(['reset', resetToken]);
      const resetRace = await Promise.allSettled([
        account.resetAdminPassword(resetToken, PASS_C, PASS_C),
        account.resetAdminPassword(resetToken, PASS_C, PASS_C),
      ]);
      assert.equal(resetRace.filter((item) => item.status === 'fulfilled').length, 1);
      assert.equal(resetRace.filter((item) => item.status === 'rejected' && item.reason.code === 'token-used').length, 1);
      await assert.rejects(account.resetAdminPassword(resetToken, PASS_C, PASS_C), (error) => error.code === 'token-used');
      useCookies(jar, { admin_session: jarCurrent(response) });
      assert.equal(await adminAuth.getCurrentAdmin(), null);

      response = await adminLogin.POST(new Request('http://internal.proxy:3000/api/admin/login', {
        method: 'POST',
        body: form({ email: ownerEmail, password: PASS_C }),
      }));
      applySetCookie(response, jar);
      const emailAdmin = await adminAuth.getCurrentAdmin();
      const staleEmailSession = await adminAuth.createAdminSession(ids.ownerId);
      const nextEmail = `owner-next-${run}@example.test`;
      const emailPreview = await account.requestAdminEmailChange(emailAdmin, PASS_C, nextEmail, load('@/lib/server/public-url').publicOrigin());
      assert.match(emailPreview, /^\/admin\/confirm-email\?token=/);
      const emailToken = tokenFrom(emailPreview, 'token');
      ratePairs.push(['email-confirm', emailToken]);
      const [emailRows] = await connection.query(
        'SELECT token_hash FROM admin_email_change_tokens WHERE admin_id = ? AND used_at IS NULL',
        [ids.ownerId],
      );
      assert.notEqual(emailRows[0].token_hash, emailToken);
      await account.confirmAdminEmailChange(emailAdmin, emailToken);
      await assert.rejects(account.confirmAdminEmailChange(emailAdmin, emailToken), (error) => error.code === 'token-used');
      useCookies(jar, { admin_session: staleEmailSession });
      assert.equal(await adminAuth.getCurrentAdmin(), null);
      useCookies(jar, { admin_session: jarCurrent(response) });
      assert.equal((await adminAuth.getCurrentAdmin()).email, nextEmail);

      const permissions = load('@/lib/admin/permissions');
      assert.equal(permissions.adminCan('owner', 'team'), true);
      assert.equal(permissions.adminCan('admin', 'team'), false);
      assert.equal(permissions.adminCan('staff', 'catalog'), false);
      assert.equal(permissions.adminCan('staff', 'payments'), false);
      const access = load('@/lib/server/admin/access');
      const adminEmail = `admin-${run}@example.test`;
      const staffEmail = `staff-${run}@example.test`;
      ratePairs.push(['login', adminEmail], ['login', staffEmail]);
      const adminResponse = await adminLogin.POST(new Request('http://internal.proxy:3000/api/admin/login', {
        method: 'POST',
        body: form({ email: adminEmail, password: PASS_A }),
      }));
      const staffResponse = await adminLogin.POST(new Request('http://internal.proxy:3000/api/admin/login', {
        method: 'POST',
        body: form({ email: staffEmail, password: PASS_A }),
      }));
      const adminToken = valueFrom(adminResponse, 'admin_session');
      const staffToken = valueFrom(staffResponse, 'admin_session');
      useCookies(jar, { admin_session: adminToken });
      const adminGate = await access.requireApiCapability(new Request('http://internal.proxy:3000/api/admin/team/invitations'), 'team');
      assert.equal(adminGate.denied.status, 303);
      assert.match(adminGate.denied.headers.get('location') ?? '', /error=forbidden/);
      useCookies(jar, { admin_session: staffToken });
      for (const capability of ['team', 'catalog', 'payments']) {
        const gate = await access.requireApiCapability(new Request('http://internal.proxy:3000/admin'), capability);
        assert.match(gate.denied.headers.get('location') ?? '', /error=forbidden/);
      }
      const staffDashboard = await access.requireApiCapability(new Request('http://internal.proxy:3000/admin'), 'dashboard');
      assert.equal(staffDashboard.denied, null);
      assert.equal(staffDashboard.admin.role, 'staff');
      useCookies(jar, { customer_session: liveCustomerToken });
      const customerGate = await access.requireApiCapability(new Request('http://internal.proxy:3000/admin'), 'dashboard');
      assert.match(customerGate.denied.headers.get('location') ?? '', /\/admin\/login$/);
      useCookies(jar, { admin_session: adminToken });
      await connection.query('UPDATE admins SET role = ? WHERE id = ?', ['staff', ids.adminId]);
      assert.equal((await adminAuth.getCurrentAdmin()).role, 'staff');
      await connection.query('UPDATE admins SET role = ? WHERE id = ?', ['admin', ids.adminId]);
      assert.equal((await adminAuth.getCurrentAdmin()).role, 'admin');

      useCookies(jar, { admin_session: jarCurrent(response) });
      const ownerNow = await adminAuth.getCurrentAdmin();
      const team = load('@/lib/server/admin/team');
      await assert.rejects(team.setTeamMemberActive(ownerNow, ids.ownerId, false), (error) => error.code === 'owner-protected');
      await assert.rejects(team.updateTeamMemberRole(ownerNow, ids.ownerId, 'staff'), (error) => error.code === 'owner-protected');
      const invited = await team.inviteTeamMember(ownerNow, 'Invited Staff', acceptedEmail, 'staff', APP);
      assert.match(invited.preview, /^\/admin\/accept-invite\?token=/);
      assert.doesNotMatch(invited.preview, /internal\.proxy/);
      const inviteToken = tokenFrom(invited.preview, 'token');
      ratePairs.push(['invite-accept', inviteToken]);
      const inviteRace = await Promise.allSettled([
        team.acceptTeamInvitation(inviteToken, PASS_A, PASS_A),
        team.acceptTeamInvitation(inviteToken, PASS_A, PASS_A),
      ]);
      assert.equal(inviteRace.filter((item) => item.status === 'fulfilled').length, 1);
      assert.equal(inviteRace.filter((item) => item.status === 'rejected' && item.reason.code === 'token-used').length, 1);
      const accepted = await adminByEmail(connection, acceptedEmail);
      extraAdminIds.push(accepted.id);
      const acceptedLogin = await adminAuth.authenticateAdmin(acceptedEmail, PASS_A);
      assert.equal(acceptedLogin.role, 'staff');
      const acceptedToken = await adminAuth.createAdminSession(accepted.id);
      useCookies(jar, { admin_session: acceptedToken });
      assert.equal((await adminAuth.getCurrentAdmin()).email, acceptedEmail);
      await team.setTeamMemberActive(ownerNow, accepted.id, false);
      assert.equal(await adminAuth.getCurrentAdmin(), null);

      const resent = await team.inviteTeamMember(ownerNow, 'Resent Staff', resentEmail, 'admin', APP);
      const staleInvite = tokenFrom(resent.preview, 'token');
      const replacement = await team.resendTeamInvitation(ownerNow, resent.invitationId, APP);
      const freshInvite = tokenFrom(replacement.preview, 'token');
      ratePairs.push(['invite-accept', staleInvite], ['invite-accept', freshInvite]);
      await assert.rejects(team.acceptTeamInvitation(staleInvite, PASS_A, PASS_A), (error) => error.code === 'token-invalid');
      await team.acceptTeamInvitation(freshInvite, PASS_A, PASS_A);
      const resentAdmin = await adminByEmail(connection, resentEmail);
      extraAdminIds.push(resentAdmin.id);
      assert.equal((await adminAuth.authenticateAdmin(resentEmail, PASS_A)).role, 'admin');
      const revoked = await team.inviteTeamMember(ownerNow, 'Revoked Staff', revokedEmail, 'staff', APP);
      const revokedToken = tokenFrom(revoked.preview, 'token');
      ratePairs.push(['invite-accept', revokedToken]);
      await team.revokeTeamInvitation(ownerNow, revoked.invitationId);
      await assert.rejects(team.acceptTeamInvitation(revokedToken, PASS_A, PASS_A), (error) => error.code === 'token-revoked');

      useCookies(jar, { admin_session: staffToken });
      assert.equal((await adminAuth.getCurrentAdmin()).id, ids.staffId);
      await team.setTeamMemberActive(ownerNow, ids.staffId, false);
      assert.equal(await adminAuth.getCurrentAdmin(), null);

      const orders = load('@/lib/server/payments/etransfer');
      const repairs = load('@/lib/server/repairs/access');
      await insertOrder(connection, ids.orderA, ids.orderNumberA, customer.id, customerEmail, now);
      await insertOrder(connection, ids.orderB, ids.orderNumberB, null, `guest-${run}@example.test`, now);
      await insertRepair(connection, ids.repairA, ids.repairNumberA, now);
      await insertRepair(connection, ids.repairB, ids.repairNumberB, now);
      const orderToken = await orders.grantOrderAccess(ids.orderNumberA);
      const repairToken = await repairs.grantRepairAccess(ids.repairA);
      const [orderGrant] = await connection.query('SELECT token_hash FROM order_access_grants WHERE order_id = ?', [ids.orderA]);
      const [repairGrant] = await connection.query('SELECT token_hash FROM repair_access_grants WHERE repair_id = ?', [ids.repairA]);
      assert.notEqual(orderGrant[0].token_hash, orderToken);
      assert.notEqual(repairGrant[0].token_hash, repairToken);
      useCookies(jar, { order_access: orderToken, repair_access: repairToken });
      assert.equal(await orders.canAccessOrder(ids.orderA), true);
      assert.equal(await orders.canAccessOrder(ids.orderB), false);
      assert.equal(await repairs.hasRepairAccessGrant(ids.repairA), true);
      assert.equal(await repairs.hasRepairAccessGrant(ids.repairB), false);
      useCookies(jar, { order_access: 'forged-token-value-not-stored', repair_access: 'forged-token-value-not-stored' });
      assert.equal(await orders.canAccessOrder(ids.orderA), false);
      assert.equal(await repairs.hasRepairAccessGrant(ids.repairA), false);

      const limits = load('@/lib/server/admin/rate-limit');
      const subject = `rate-${run}@example.test`;
      ratePairs.push(['forgot-password', subject]);
      for (let attempt = 0; attempt < 5; attempt += 1) assert.equal(await limits.allowAdminAttempt('forgot-password', subject), true);
      assert.equal(await limits.allowAdminAttempt('forgot-password', subject), false);
    });
  });
});

async function adminByEmail(connection, email) {
  const [rows] = await connection.query('SELECT id, email, role FROM admins WHERE email = ?', [email]);
  assert.equal(rows.length, 1);
  return rows[0];
}

function form(values) {
  const body = new FormData();
  for (const [key, value] of Object.entries(values)) body.set(key, value);
  return body;
}

function jarCurrent(response) {
  return valueFrom(response, 'admin_session');
}

function valueFrom(response, name) {
  const line = cookieLine(response, name);
  assert.ok(line);
  return decodeURIComponent(line.split(';', 1)[0].slice(name.length + 1));
}

async function insertOrder(connection, id, number, customerId, email, now) {
  await connection.query(
    `INSERT INTO orders (
       id, order_number, customer_id, customer_name, customer_email, customer_phone,
       address_line_1, city, region, postal_code, country, payment_method,
       subtotal_cents, delivery_cents, tax_cents, total_cents, created_at, updated_at
     ) VALUES (?, ?, ?, 'Auth Customer', ?, '4165550100', '1 Test Street', 'Toronto', 'ON', 'A1A 1A1', 'Canada', 'etransfer', 100, 0, 0, 100, ?, ?)`,
    [id, number, customerId, email, now, now],
  );
}

async function insertRepair(connection, id, number, now) {
  await connection.query(
    `INSERT INTO repair_bookings (
       id, repair_number, customer_name, customer_email, customer_phone,
       device_type, brand, model, service_type, issue_description, urgency, status, created_at, updated_at
     ) VALUES (?, ?, 'Auth Customer', ?, '4165550100', 'phone', 'Brand', 'Model', 'screen', 'cracked', 'normal', 'submitted', ?, ?)`,
    [id, number, `${id}@example.test`, now, now],
  );
}
