const test = require("node:test");
const assert = require("node:assert/strict");
const { createLoader } = require("./loader.cjs");

const settings = ["tax", "delivery", "announcements"];

test("admin settings allow localhost in development and only touchtel.ca in production", async () => {
  const previous = { NODE_ENV: process.env.NODE_ENV, APP_URL: process.env.APP_URL };
  const routes = Object.fromEntries(settings.map((name) => [name, createLoader({
    "@/lib/server/admin-auth": { getCurrentAdmin: async () => ({ id: "admin", role: "owner" }) },
  })(`@/app/api/admin/settings/${name}/route`).POST]));

  async function post(name, url, origin) {
    const headers = {};
    if (origin !== undefined) headers.origin = origin;
    const response = await routes[name](new Request(`${url}/api/admin/settings/${name}`, { method: "POST", headers, body: new FormData() }));
    const location = response.headers.get("location") ?? "";
    const body = response.status === 403 ? await response.json() : null;
    return { status: response.status, location, error: body?.error };
  }

  try {
    process.env.NODE_ENV = "development";
    process.env.APP_URL = "https://touchtel.ca";
    for (const name of settings) {
      for (const local of ["http://localhost:3000", "http://127.0.0.1:3000", "http://[::1]:3000"]) {
        const allowed = await post(name, local, local);
        assert.equal(allowed.status, 303, `${name} ${local}`);
        assert.match(allowed.location, /^\/admin\/settings\?error=/);
        assert.doesNotMatch(allowed.location, /^https?:/);
      }
      for (const origin of [undefined, "null", "https://evil.test", "http://localhost:3001", "https://touchtel.ca"]) {
        const denied = await post(name, "http://localhost:3000", origin);
        assert.equal(denied.status, 403, `${name} ${origin}`);
        assert.equal(denied.error, "Invalid request origin.");
      }
    }

    process.env.NODE_ENV = "production";
    for (const live of ["https://touchtel.ca", "https://www.touchtel.ca"]) {
      process.env.APP_URL = live;
      for (const name of settings) {
        const allowed = await post(name, "http://0.0.0.0:3000", live);
        assert.equal(allowed.status, 303, `${name} ${live}`);
        assert.match(allowed.location, /^\/admin\/settings\?error=/);
        for (const origin of [undefined, "null", "http://localhost:3000", "http://touchtel.ca", live === "https://touchtel.ca" ? "https://www.touchtel.ca" : "https://touchtel.ca", "https://touchtel.ca.evil.test"]) {
          assert.equal((await post(name, live, origin)).status, 403, `${name} ${live} ${origin}`);
        }
      }
    }
    for (const configured of [undefined, "https://localhost:3000", "https://evil.test"]) {
      if (configured === undefined) delete process.env.APP_URL;
      else process.env.APP_URL = configured;
      for (const name of settings) {
        assert.equal((await post(name, "http://localhost:3000", "http://localhost:3000")).status, 403, `${name} ${configured}`);
      }
    }
  } finally {
    for (const [key, value] of Object.entries(previous)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  }
});
