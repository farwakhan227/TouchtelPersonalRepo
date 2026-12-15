const assert = require("node:assert/strict");
const { test } = require("node:test");
const { createLoader } = require("./loader.cjs");

const load = createLoader();

function request() {
  return new Request("http://localhost:3000/api/admin/repairs/walk-in");
}

function form(email = "") {
  const data = new FormData();
  data.set("name", "Walk In Customer");
  data.set("phone", "416-555-0199");
  data.set("email", email);
  data.set("device", "Mobile Phone");
  data.set("brand", "Apple");
  data.set("model", "iPhone 14");
  data.set("service", "Screen / Panel Replacement");
  data.set("issue", "The screen is cracked across the front.");
  data.set("customerNote", "Counter drop-off");
  return data;
}

test("online repair booking still requires an email", async () => {
  await assert.rejects(load("@/lib/server/repairs/bookings").createRepairBooking(new FormData()), (error) => error.code === "invalid");
});

test("a walk-in repair can omit email and still rejects an invalid address", async () => {
  const api = load("@/lib/server/repairs/bookings");
  const invalid = form("not-an-email");
  await assert.rejects(api.createWalkInRepair(invalid, request()), (error) => error.code === "invalid-email");
  const missingPhone = form();
  missingPhone.set("phone", "12");
  await assert.rejects(api.createWalkInRepair(missingPhone, request()), (error) => error.code === "invalid-phone");
});

function repairDb(sent) {
  let schema;
  const writes = [];
  const db = {
    select() {
      return { from() {
        const query = {
          where() { return query; },
          orderBy() { return query; },
          limit() { return query; },
          for() { return query; },
          then(resolve) { return Promise.resolve([]).then(resolve); },
        };
        return query;
      } };
    },
    insert(table) { return { values: async (value) => { writes.push({ table, value }); return [{ affectedRows: 1 }]; } }; },
    transaction: async (work) => work(db),
  };
  const local = createLoader({
    "@/db": { getDb: () => db },
    "@/lib/server/mail": { sendTextEmail: async (to, subject, text) => { sent.push({ to, subject, text }); return "sent"; } },
  });
  schema = local("@/db/schema");
  return { api: local("@/lib/server/repairs/bookings"), schema, writes };
}

test("a walk-in repair keeps the tracking number and emails the tracking link", async () => {
  const sent = [];
  const { api, schema, writes } = repairDb(sent);
  const created = await api.createWalkInRepair(form("walkin@example.com"), request());
  const repair = writes.find((entry) => entry.table === schema.repairBookings).value;
  const history = writes.find((entry) => entry.table === schema.repairStatusHistory).value;
  assert.equal(repair.source, "walk-in");
  assert.equal(repair.status, "submitted");
  assert.equal(repair.customerEmail, "walkin@example.com");
  assert.equal(repair.customerPhone, "4165550199");
  assert.equal(repair.customerId, null);
  assert.equal(repair.storeCustomerId, null);
  assert.equal(history.status, "submitted");
  assert.equal(created.repairNumber, repair.repairNumber);
  assert.match(created.repairNumber, /^TT-R-\d{4}-\d{6}$/);
  assert.equal(created.emailStatus, "sent");
  assert.equal(sent.length, 1);
  assert.match(sent[0].text, new RegExp(created.repairNumber));
  assert.match(sent[0].text, new RegExp(`/track\\?id=${created.repairNumber}`));
});

test("a walk-in repair without an email is saved and no tracking email is sent", async () => {
  const sent = [];
  const { api, schema, writes } = repairDb(sent);
  const created = await api.createWalkInRepair(form(""), request());
  const repair = writes.find((entry) => entry.table === schema.repairBookings).value;
  assert.equal(repair.customerEmail, "");
  assert.equal(repair.source, "walk-in");
  assert.equal(created.emailStatus, "skipped");
  assert.equal(sent.length, 0);
  assert.match(created.trackingUrl, new RegExp(`/track\\?id=${created.repairNumber}`));
});

test("a new repair customer is saved only when requested", async () => {
  const skipped = repairDb([]);
  const once = form("once@example.com");
  once.set("customerMode", "new");
  once.set("saveCustomer", "0");
  once.set("name", "Once Customer");
  await skipped.api.createWalkInRepair(once, request());
  const onceRepair = skipped.writes.find((entry) => entry.table === skipped.schema.repairBookings).value;
  assert.equal(onceRepair.customerName, "Once Customer");
  assert.equal(onceRepair.storeCustomerId, null);
  assert.equal(onceRepair.repairNumber.startsWith("TT-R-"), true);
  assert.equal(skipped.writes.some((entry) => entry.table === skipped.schema.storeCustomers), false);

  const saved = repairDb([]);
  const linked = form("saved@example.com");
  linked.set("customerMode", "new");
  linked.set("saveCustomer", "1");
  linked.set("name", "Saved Customer");
  await saved.api.createWalkInRepair(linked, request());
  const savedRepair = saved.writes.find((entry) => entry.table === saved.schema.repairBookings).value;
  const customer = saved.writes.find((entry) => entry.table === saved.schema.storeCustomers).value;
  assert.equal(savedRepair.customerName, "Saved Customer");
  assert.equal(savedRepair.storeCustomerId, customer.id);
});

test("staff can open create repair from the repair navigation", () => {
  const hrefs = load("@/components/admin/admin-nav").adminNavigationForRole("staff").flatMap((section) => section.items.map((item) => item.href));
  assert.ok(hrefs.includes("/admin/repairs/new"));
  assert.ok(hrefs.includes("/admin/repairs"));
});
