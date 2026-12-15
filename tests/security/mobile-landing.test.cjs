const assert = require("node:assert/strict");
const { test } = require("node:test");
const { createLoader } = require("./loader.cjs");

const landing = createLoader()("@/lib/site/mobile-landing");

test("phones open shop first and a chosen home page stays put", () => {
  assert.equal(landing.shouldOpenShopOnMobile(true, false), true);
  assert.equal(landing.shouldOpenShopOnMobile(true, true), false);
  assert.equal(landing.shouldOpenShopOnMobile(false, false), false);
  assert.equal(landing.MOBILE_LANDING_QUERY, "(max-width: 760px)");
});
