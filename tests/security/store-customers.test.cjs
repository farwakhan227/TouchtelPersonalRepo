const assert = require("node:assert/strict");
const { randomUUID } = require("node:crypto");
const { test } = require("node:test");
const { createLoader } = require("./loader.cjs");

const load = createLoader();

const catalogProduct = {
  id: "case-1",
  name: "Case",
  sku: "CASE",
  published: true,
  archivedAt: null,
  stockQuantity: 4,
  trackInventory: true,
  priceCents: 1000,
  onlinePriceCents: null,
  promotionalPriceCents: null,
  compareAtPriceCents: null,
};

function saleDb() {
  let schema;
  const writes = [];
  const db = {
    select() {
      return { from(table) {
        const query = {
          where() { return query; },
          orderBy() { return query; },
          limit() { return query; },
          for() { return query; },
          then(resolve) { return Promise.resolve(table === schema.products ? [catalogProduct] : []).then(resolve); },
        };
        return query;
      } };
    },
    update() { return { set() { return { where: async () => [{ affectedRows: 1 }] }; } }; },
    insert(table) { return { values: async (value) => { writes.push({ table, value }); return [{ affectedRows: 1 }]; } }; },
    transaction: async (work) => work(db),
  };
  const local = createLoader({
    "@/db": { getDb: () => db },
    "@/lib/server/catalog/settings": { defaultTaxRate: async () => 0 },
  });
  schema = local("@/db/schema");
  return { api: local("@/lib/server/orders/walk-in"), schema, writes };
}

function sale(extra = {}) {
  return {
    saleKey: randomUUID(),
    items: [{ id: "case-1", quantity: 1, tax: false }],
    payments: [{ method: "cash", amountCents: 1000 }],
    ...extra,
  };
}

test("walk-in mode ignores customer fields and does not save a customer", async () => {
  const { readWalkInSale } = load("@/lib/server/orders/walk-in");
  const read = readWalkInSale(sale({
    customer: { mode: "walk-in" },
    customerName: "A",
    email: "not-an-email",
    phone: "nope",
  }));
  assert.equal(read.customer.mode, "walk-in");
  assert.equal(read.customerName, "Walk-in customer");
  assert.equal(read.customerEmail, "");
  assert.equal(read.customerPhone, "");
  const db = saleDb();
  await db.api.createWalkInSale(sale({
    customer: { mode: "walk-in" },
    customerName: "A",
    phone: "nope",
  }), "admin-1");
  const order = db.writes.find((entry) => entry.table === db.schema.orders).value;
  assert.equal(order.storeCustomerId, null);
  assert.equal(order.customerName, "Walk-in customer");
  assert.equal(order.paymentStatus, "paid");
  assert.equal(db.writes.some((entry) => entry.table === db.schema.storeCustomers), false);
  assert.throws(() => readWalkInSale(sale({ customer: { mode: "new", name: "A", phone: "+44 20 7946 0958" } })), (error) => error.code === "invalid-customer");
  assert.throws(() => readWalkInSale(sale({ customer: { mode: "new", name: "Ada Lovelace", phone: "call me" } })), (error) => error.code === "invalid-phone");
});

test("customer list totals qualify columns and an empty result stays empty", async () => {
  let fields;
  const query = {
    from() { return query; },
    where() { return query; },
    orderBy() { return query; },
    limit: async () => [],
  };
  const local = createLoader({
    "@/db": { getDb: () => ({ select(value) { fields = value; return query; } }) },
  });
  const rows = await local("@/lib/server/customers/store").listStoreCustomers("");
  assert.deepEqual(rows, []);
  const text = [fields.purchases, fields.paid, fields.repairs].map((value) => (value.queryChunks ?? []).map((chunk) => Array.isArray(chunk.value) ? chunk.value.join("") : "").join("")).join("\n");
  assert.match(text, /orders\.store_customer_id = store_customers\.id/);
  assert.match(text, /orders\.id = order_payments\.order_id/);
  assert.match(text, /repair_bookings\.store_customer_id = store_customers\.id/);
});

test("customers are listed for staff and a balance stays on the customer", () => {
  const hrefs = load("@/components/admin/admin-nav").adminNavigationForRole("staff").flatMap((section) => section.items.map((item) => item.href));
  assert.ok(hrefs.includes("/admin/customers"));
  assert.equal(load("@/lib/admin/permissions").adminPathCapability("/admin/customers"), "orders");
  const { assertWalkInPayments, readWalkInSale } = load("@/lib/server/orders/walk-in");
  assert.deepEqual(assertWalkInPayments([{ method: "cash", amountCents: 400 }], 1000, true), { cardCents: 0, paidCents: 400, pendingCents: 600 });
  assert.deepEqual(assertWalkInPayments([], 1000, true), { cardCents: 0, paidCents: 0, pendingCents: 1000 });
  assert.throws(() => readWalkInSale(sale({ payments: [] })), (error) => error.code === "invalid-payment");
  assert.throws(() => readWalkInSale(sale({ priorPayments: [{ orderId: "11111111-1111-4111-8111-111111111111", method: "cash", amountCents: 100 }] })), (error) => error.code === "invalid-payment");
  assert.equal(readWalkInSale(sale({ paymentNote: "  Counter  " })).paymentNote, "Counter");
  assert.throws(() => assertWalkInPayments([{ method: "cash", amountCents: 400 }], 1000), (error) => error.code === "invalid-payment");
});

test("a new customer can leave a balance and a walk-in cannot", async () => {
  const partial = saleDb();
  const customerId = randomUUID();
  const placed = await partial.api.createWalkInSale(sale({
    customer: { mode: "new", name: "Ada Lovelace", phone: "+44 20 7946 0958", email: "ada@example.com" },
    payments: [{ method: "cash", amountCents: 400 }],
  }), "admin-1");
  const customer = partial.writes.find((entry) => entry.table === partial.schema.storeCustomers).value;
  const order = partial.writes.find((entry) => entry.table === partial.schema.orders).value;
  const payments = partial.writes.filter((entry) => entry.table === partial.schema.orderPayments);
  assert.equal(customer.name, "Ada Lovelace");
  assert.equal(customer.email, "ada@example.com");
  assert.equal(order.storeCustomerId, customer.id);
  assert.equal(order.customerId, null);
  assert.equal(order.paymentStatus, "pending");
  assert.equal(order.paymentPaidAt, null);
  assert.equal(order.totalCents, 1000);
  assert.equal(payments.length, 1);
  assert.equal(payments[0].value.amountCents, 400);
  assert.equal(placed.orderId, order.id);

  const unpaid = saleDb();
  await unpaid.api.createWalkInSale(sale({
    customer: { mode: "new", name: "Grace Hopper", phone: "", email: "" },
    payments: [],
  }), "admin-1");
  const open = unpaid.writes.find((entry) => entry.table === unpaid.schema.orders).value;
  assert.equal(open.paymentStatus, "unpaid");
  assert.equal(unpaid.writes.some((entry) => entry.table === unpaid.schema.orderPayments), false);

  const blocked = saleDb();
  await assert.rejects(blocked.api.createWalkInSale(sale({ payments: [{ method: "cash", amountCents: 400 }] }), "admin-1"), (error) => error.code === "invalid-payment");
  await assert.rejects(blocked.api.createWalkInSale(sale({
    customer: { mode: "new", name: "Ada Lovelace", email: "ada@example.com" },
    payments: [{ method: "cash", amountCents: 1001 }],
  }), "admin-1"), (error) => error.code === "invalid-payment");
  await assert.rejects(blocked.api.createWalkInSale(sale({
    customer: { mode: "existing", id: customerId },
    payments: [{ method: "cash", amountCents: 1000 }],
  }), "admin-1"), (error) => error.code === "customer-not-found");
  assert.equal(blocked.writes.some((entry) => entry.table === blocked.schema.orders), false);
});

test("an unsaved new customer stays on the sale without a customer record", async () => {
  const once = saleDb();
  const placed = await once.api.createWalkInSale(sale({
    customer: { mode: "new", save: false, name: "Ada Lovelace", phone: "+44 20 7946 0958", email: "ada@example.com" },
    payments: [{ method: "cash", amountCents: 1000 }],
  }), "admin-1");
  const order = once.writes.find((entry) => entry.table === once.schema.orders).value;
  assert.equal(order.customerName, "Ada Lovelace");
  assert.equal(order.customerPhone, "+44 20 7946 0958");
  assert.equal(order.customerEmail, "ada@example.com");
  assert.equal(order.storeCustomerId, null);
  assert.equal(order.paymentStatus, "paid");
  assert.equal(once.writes.some((entry) => entry.table === once.schema.storeCustomers), false);
  assert.equal(placed.orderId, order.id);
  await assert.rejects(once.api.createWalkInSale(sale({
    customer: { mode: "new", save: false, name: "Ada Lovelace", phone: "+44 20 7946 0958", email: "ada@example.com" },
    payments: [{ method: "cash", amountCents: 400 }],
  }), "admin-1"), (error) => error.code === "invalid-payment");
});

test("a later payment clears the balance and marks the sale paid", async () => {
  let schema;
  const writes = [];
  const updates = [];
  const orderId = randomUUID();
  const customerId = randomUUID();
  const order = { id: orderId, storeCustomerId: customerId, fulfillmentStatus: "completed", totalCents: 1000 };
  const db = {
    select() {
      return { from(table) {
        const rows = table === schema.orders ? [order] : [{ paid: 400 }];
        const query = {
          where() { return query; },
          limit() { return query; },
          for() { return query; },
          then(resolve) { return Promise.resolve(rows).then(resolve); },
        };
        return query;
      } };
    },
    update() { return { set(value) { return { where: async () => { updates.push(value); return [{ affectedRows: 1 }]; } }; } }; },
    insert(table) { return { values: async (value) => { writes.push({ table, value }); return [{ affectedRows: 1 }]; } }; },
    transaction: async (work) => work(db),
  };
  const local = createLoader({ "@/db": { getDb: () => db } });
  schema = local("@/db/schema");
  const { recordStorePayment } = local("@/lib/server/customers/store");
  await assert.rejects(recordStorePayment(orderId, "cash", 700), (error) => error.code === "invalid-balance");
  const cleared = await recordStorePayment(orderId, "card", 600);
  assert.equal(cleared.paymentStatus, "paid");
  assert.equal(cleared.pendingCents, 0);
  assert.equal(writes.at(-1).table, schema.orderPayments);
  assert.equal(writes.at(-1).value.amountCents, 600);
  assert.equal(writes.at(-1).value.method, "card");
  assert.equal(updates.at(-1).paymentStatus, "paid");
  assert.equal(typeof updates.at(-1).paymentPaidAt, "string");
});

test("customer search does not require an Origin header", async () => {
  const { GET } = createLoader({
    "@/lib/server/admin-auth": { getCurrentAdmin: async () => ({ id: "admin-1", role: "staff" }) },
    "@/lib/server/customers/store": { searchStoreCustomers: async (query) => [{ id: "customer-1", name: query, phone: null, email: null }] },
  })("@/app/api/admin/customers/route");
  const response = await GET(new Request("http://localhost:3000/api/admin/customers?q=Ada"));
  assert.equal(response.status, 200);
  const body = await response.json();
  assert.equal(body.customers[0].name, "Ada");
});

test("a recorded payment stays on the admin origin", async () => {
  const previous = process.env.NODE_ENV;
  process.env.NODE_ENV = "development";
  const customerId = randomUUID();
  const orderId = randomUUID();
  let recorded = null;
  const { POST } = createLoader({
    "@/lib/server/admin-auth": { getCurrentAdmin: async () => ({ id: "admin-1", role: "staff" }) },
    "@/lib/server/customers/store": {
      recordStorePayment: async (...args) => {
        recorded = args;
        return { paymentStatus: "paid", pendingCents: 0 };
      },
    },
  })("@/app/api/admin/customers/payments/route");
  const form = new FormData();
  form.set("orderId", orderId);
  form.set("method", "cash");
  form.set("amount", "10.50");
  form.set("returnTo", `/admin/customers/${customerId}`);
  try {
    const denied = await POST(new Request("http://localhost:3000/api/admin/customers/payments", { method: "POST", body: form }));
    assert.equal(denied.status, 303);
    assert.equal(denied.headers.get("location"), `/admin/customers/${customerId}?error=origin`);
    assert.equal(recorded, null);
    const allowed = new FormData();
    allowed.set("orderId", orderId);
    allowed.set("method", "cash");
    allowed.set("amount", "10.50");
    allowed.set("returnTo", `/admin/customers/${customerId}`);
    const saved = await POST(new Request("http://localhost:3000/api/admin/customers/payments", {
      method: "POST",
      headers: { origin: "http://localhost:3000" },
      body: allowed,
    }));
    assert.equal(saved.status, 303);
    assert.equal(saved.headers.get("location"), `/admin/customers/${customerId}?saved=payment`);
    assert.deepEqual(recorded, [orderId, "cash", 1050, null]);
  } finally {
    if (previous === undefined) delete process.env.NODE_ENV;
    else process.env.NODE_ENV = previous;
  }
});
