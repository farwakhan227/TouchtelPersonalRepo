/* eslint-disable @typescript-eslint/no-require-imports */
const test = require('node:test');
const assert = require('node:assert/strict');
const {createLoader} = require('./loader.cjs');

test('admin auth navigation stays relative with production APP_URL on localhost and production', async () => {
  const previous = process.env.APP_URL;
  process.env.APP_URL = 'https://touchtel.ca';
  try {
    let current = null;
    const load = createLoader({
      '../admin.css': {},
      'next/navigation': {redirect: path => {throw new Error(`redirect:${path}`);}},
      '@/components/admin/admin-shell': {AdminShell: () => null},
      '@/lib/server/admin-auth': {
        getCurrentAdmin: async () => current,
        authenticateAdmin: async (email, password) => password === 'correct' ? {id: 'owner'} : null,
        createAdminSession: async () => 'session-token', destroyAdminSession: async () => {},
        ADMIN_SESSION_COOKIE: 'admin_session', adminSessionCookieOptions: () => ({httpOnly: true, path: '/'}),
      },
      '@/lib/server/admin/rate-limit': {claimRateLimit: async () => 'claim', releaseRateLimit: async () => {}},
    });
    const redirects = load('@/lib/server/admin/redirect');
    const layout = load('@/app/admin/(panel)/layout').default;
    await assert.rejects(layout({children: null}), /^Error: redirect:\/admin\/login$/);
    const access = load('@/lib/server/admin/access');
    await assert.rejects(access.requireAdminCapability('dashboard'), /^Error: redirect:\/admin\/login$/);
    for (const origin of ['http://localhost:3000', 'https://touchtel.ca', 'http://internal.proxy:3000']) {
      const request = new Request(`${origin}/admin`);
      assert.equal((await access.requireApiCapability(request, 'dashboard')).denied.headers.get('location'), '/admin/login');
      assert.equal(redirects.adminRedirect('/admin/login', request).headers.get('location'), '/admin/login');
      assert.equal(new URL('/admin/login', origin).origin, origin);
      for (const [password, expected] of [['wrong', '/admin/login?error=invalid'], ['correct', '/admin']]) {
        const body = new FormData(); body.set('email', 'admin@example.test'); body.set('password', password);
        body.set('next', 'https://evil.test');
        const response = await load('@/app/api/admin/login/route').POST(new Request(`${origin}/api/admin/login`, {method: 'POST', body}));
        assert.equal(response.status, 303);
        assert.equal(response.headers.get('location'), expected);
        if (password === 'correct') assert.match(response.headers.get('set-cookie'), /admin_session=session-token/);
      }
      const logout = await load('@/app/api/admin/logout/route').POST(request);
      assert.equal(logout.headers.get('location'), '/admin/login');
      assert.match(logout.headers.get('set-cookie'), /admin_session=/);
    }
    for (const path of ['https://evil.test/admin', '//evil.test/admin', '/admin/../../evil', '/admin\\evil']) {
      assert.throws(() => redirects.adminRedirect(path), /Invalid admin redirect/);
    }
    const url = redirects.adminURL('/admin/login');
    url.searchParams.set('next', '/admin/confirm-email?token=abc');
    assert.equal(redirects.adminRedirect(url).headers.get('location'), '/admin/login?next=%2Fadmin%2Fconfirm-email%3Ftoken%3Dabc');
    assert.equal(load('@/lib/server/public-url').publicUrl('/admin/reset-password?token=email'), 'https://touchtel.ca/admin/reset-password?token=email');
    current = {id: 'staff', role: 'staff'};
    assert.equal((await access.requireApiCapability(new Request('http://localhost:3000/admin'), 'team')).denied.headers.get('location'), '/admin?error=forbidden');
  } finally {
    if (previous === undefined) delete process.env.APP_URL;
    else process.env.APP_URL = previous;
  }
});
