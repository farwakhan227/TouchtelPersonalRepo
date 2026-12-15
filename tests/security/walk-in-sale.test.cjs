const assert = require("node:assert/strict");
const { randomUUID } = require("node:crypto");
const { test } = require("node:test");
const { createLoader } = require("./loader.cjs");

const load = createLoader();

test("walk-in payment labels keep cash, card and e-transfer in a stable order", () => {
  const { walkInPaymentSummary } = load("@/lib/orders/status");
  assert.equal(walkInPaymentSummary(["card", "cash", "cash"]), "Cash + Card machine");
  assert.equal(walkInPaymentSummary(["etransfer"]), "E-Transfer");
});

test("staff can open in-store sales from the orders navigation", () => {
  const { adminNavigationForRole } = load("@/components/admin/admin-nav");
  const hrefs = adminNavigationForRole("staff").flatMap((section) => section.items.map((item) => item.href));
  assert.ok(hrefs.includes("/admin/sales"));
  assert.ok(hrefs.includes("/admin/orders"));
});

test("complete sale stays blocked until the payment details are valid", () => {
  const { saleCompleteBlock, saleContactIssue } = load("@/lib/orders/sale-form");
  const ready = { submitting: false, quoting: false, planOk: true, planMessage: "", cashReady: true, received: "" };
  assert.equal(saleCompleteBlock(ready), "");
  assert.equal(saleCompleteBlock({ ...ready, submitting: true }), "");
  assert.equal(saleCompleteBlock({ ...ready, quoting: true }), "Calculating the total.");
  assert.equal(saleCompleteBlock({ ...ready, planOk: false, planMessage: "Select a customer." }), "Select a customer.");
  assert.equal(saleCompleteBlock({ ...ready, planOk: false, planMessage: "" }), "The sale total could not be calculated.");
  assert.equal(saleCompleteBlock({ ...ready, cashReady: false, received: "" }), "Enter the cash amount received.");
  assert.equal(saleCompleteBlock({ ...ready, cashReady: false, received: "1.00" }), "Amount received must cover the cash amount.");
  assert.equal(saleContactIssue("", ""), "");
  assert.equal(saleContactIssue("not-an-email", ""), "Enter a valid email address, or leave it blank.");
  assert.equal(saleContactIssue("ada@shop.test", "12"), "Enter a valid phone number, or leave it blank.");
  assert.equal(saleContactIssue("ada@shop.test", "+44 20 7946 0958"), "");
});

function quoteApi(rows, taxRate = 1300) {
  const api = createLoader({
    "@/db": { getDb: () => ({ select: () => ({ from: () => ({ where: async () => rows }) }) }) },
    "@/lib/server/catalog/settings": { defaultTaxRate: async () => taxRate },
  })("@/lib/server/orders/walk-in");
  return api;
}

const catalogProduct = {
  id: "case-1",
  name: "Case",
  sku: "CASE",
  published: false,
  archivedAt: null,
  stockQuantity: 1,
  trackInventory: true,
  priceCents: 1000,
  onlinePriceCents: null,
  promotionalPriceCents: null,
  compareAtPriceCents: null,
};

test("walk-in quotes use the configured tax rate and can include unpublished products", async () => {
  const api = quoteApi([catalogProduct]);
  const taxed = await api.quoteWalkInSale({ items: [{ id: "case-1", quantity: 1, tax: true }] });
  assert.equal(taxed.subtotalCents, 1000);
  assert.equal(taxed.taxCents, 130);
  assert.equal(taxed.totalCents, 1130);
  assert.equal(taxed.lines[0].published, false);
  const untaxed = await api.quoteWalkInSale({ items: [{ id: "case-1", quantity: 1, tax: false }] });
  assert.equal(untaxed.taxCents, 0);
  assert.equal(untaxed.totalCents, 1000);
  assert.equal(untaxed.taxRate, 1300);
  await assert.rejects(api.quoteWalkInSale({ items: [{ id: "case-1", quantity: 2, tax: false }] }), (error) => error.code === "insufficient-stock");
  await assert.rejects(api.quoteWalkInSale({ items: [{ id: "missing", quantity: 1, tax: false }] }), (error) => error.code === "unavailable-product");
});

test("sale price is charged and untracked products ignore stock", async () => {
  const api = quoteApi([{ ...catalogProduct, published: true, promotionalPriceCents: 800, stockQuantity: 0, trackInventory: false }]);
  const quote = await api.quoteWalkInSale({ items: [{ id: "case-1", quantity: 2, tax: true }] });
  assert.equal(quote.lines[0].unitPriceCents, 800);
  assert.equal(quote.subtotalCents, 1600);
  assert.equal(quote.taxCents, 208);
  assert.equal(quote.totalCents, 1808);
});

test("payments must equal the server total and card charges are separate", () => {
  const { assertWalkInPayments, cardPortionCents } = load("@/lib/server/orders/walk-in");
  const split = [{ method: "cash", amountCents: 5000 }, { method: "card", amountCents: 5000 }];
  assert.equal(cardPortionCents(split), 5000);
  assert.deepEqual(assertWalkInPayments(split, 10000), { cardCents: 5000, paidCents: 10000, pendingCents: 0 });
  assert.throws(() => assertWalkInPayments([{ method: "cash", amountCents: 4000 }], 5000), /invalid-payment/);
  assert.deepEqual(assertWalkInPayments([{ method: "card", amountCents: 49 }], 49), { cardCents: 49, paidCents: 49, pendingCents: 0 });
});

test("admin discount and any valid phone are applied before the payment total", async () => {
  const api = quoteApi([catalogProduct]);
  const percent = await api.quoteWalkInSale({
    items: [{ id: "case-1", quantity: 1, tax: true }],
    discount: { type: "percent", percent: 10 },
  });
  assert.equal(percent.discountCents, 100);
  assert.equal(percent.subtotalCents, 900);
  assert.equal(percent.taxCents, 117);
  assert.equal(percent.totalCents, 1017);
  const fixed = await api.quoteWalkInSale({
    items: [{ id: "case-1", quantity: 1, tax: false }],
    discount: { type: "fixed", amountCents: 250 },
  });
  assert.equal(fixed.discountCents, 250);
  assert.equal(fixed.totalCents, 750);
  await assert.rejects(
    api.quoteWalkInSale({ items: [{ id: "case-1", quantity: 1, tax: false }], discount: { type: "fixed", amountCents: 1001 } }),
    (error) => error.code === "invalid-discount",
  );
  const sale = {
    saleKey: randomUUID(),
    items: [{ id: "case-1", quantity: 1, tax: false }],
    payments: [{ method: "cash", amountCents: 400 }, { method: "card", amountCents: 600 }],
    phone: "+44 20 7946 0958",
  };
  const read = api.readWalkInSale(sale);
  assert.equal(read.customerPhone, "+44 20 7946 0958");
  assert.deepEqual(read.payments.map((payment) => [payment.method, payment.amountCents]), [["cash", 400], ["card", 600]]);
  assert.throws(() => api.readWalkInSale({ ...sale, phone: "call me" }), (error) => error.code === "invalid-phone");
});

test("a walk-in sale records the source, payments and stock only when tracking is on", async () => {
  let schema;
  let placed = null;
  const writes = [];
  const updates = [];
  const product = { ...catalogProduct, stockQuantity: 4 };
  function rowsFor(table) {
    if (table === schema.products) return [product];
    if (table === schema.orders) return placed ? [placed] : [];
    return [];
  }
  const db = {
    select() {
      return { from(table) {
        const query = {
          where() { return query; },
          orderBy() { return query; },
          limit() { return query; },
          for() { return query; },
          then(resolve) { return Promise.resolve(rowsFor(table)).then(resolve); },
        };
        return query;
      } };
    },
    update() { return { set() { return { where: async () => { updates.push("stock"); return [{ affectedRows: 1 }]; } }; } }; },
    insert(table) { return { values: async (value) => { writes.push({ table, value }); return [{ affectedRows: 1 }]; } }; },
    transaction: async (work) => work(db),
  };
  const local = createLoader({
    "@/db": { getDb: () => db },
    "@/lib/server/catalog/settings": { defaultTaxRate: async () => 0 },
  });
  schema = local("@/db/schema");
  const api = local("@/lib/server/orders/walk-in");
  const sale = {
    saleKey: randomUUID(),
    customerName: "",
    email: "",
    phone: "",
    items: [{ id: product.id, quantity: 2, tax: false }],
    payments: [{ method: "cash", amountCents: 1000 }, { method: "card", amountCents: 1000 }],
    paymentNote: "Drawer 2",
  };
  const placedSale = await api.createWalkInSale(sale, "admin-1");
  const order = writes.find((entry) => entry.table === schema.orders).value;
  const item = writes.find((entry) => entry.table === schema.orderItems).value;
  const payments = writes.filter((entry) => entry.table === schema.orderPayments).map((entry) => entry.value);
  const adjustment = writes.find((entry) => entry.table === schema.inventoryAdjustments).value;
  assert.equal(order.source, "walk-in");
  assert.equal(order.paymentStatus, "paid");
  assert.equal(order.fulfillmentStatus, "completed");
  assert.equal(order.totalCents, 2000);
  assert.equal(order.providerPaymentId, null);
  assert.equal(order.paymentProvider, null);
  assert.equal(payments[0].note, "Drawer 2");
  assert.equal(payments[1].note, "Drawer 2");
  assert.equal(order.customerName, "Walk-in customer");
  assert.equal(item.trackInventory, true);
  assert.equal(item.unitPriceCents, 1000);
  assert.equal(adjustment.changeAmount, -2);
  assert.equal(updates.length, 1);
  assert.deepEqual(payments.map((payment) => [payment.method, payment.amountCents, payment.providerPaymentId]), [
    ["cash", 1000, null],
    ["card", 1000, null],
  ]);
  placed = { id: placedSale.orderId, orderNumber: placedSale.orderNumber, source: "walk-in" };
  const again = await api.createWalkInSale(sale, "admin-1");
  assert.equal(again.reused, true);
  assert.equal(again.orderNumber, placedSale.orderNumber);
  assert.equal(writes.length, 6);
  assert.equal(updates.length, 1);
});

test("products that do not track inventory can be sold in store without a stock change", async () => {
  let schema;
  const writes = [];
  const updates = [];
  const product = { ...catalogProduct, stockQuantity: 0, trackInventory: false };
  const db = {
    select() {
      return { from(table) {
        const query = {
          where() { return query; },
          orderBy() { return query; },
          limit() { return query; },
          for() { return query; },
          then(resolve) { return Promise.resolve(table === schema.products ? [product] : []).then(resolve); },
        };
        return query;
      } };
    },
    update() { return { set() { return { where: async () => { updates.push("stock"); return [{ affectedRows: 1 }]; } }; } }; },
    insert(table) { return { values: async (value) => { writes.push({ table, value }); return [{ affectedRows: 1 }]; } }; },
    transaction: async (work) => work(db),
  };
  const local = createLoader({
    "@/db": { getDb: () => db },
    "@/lib/server/catalog/settings": { defaultTaxRate: async () => 0 },
  });
  schema = local("@/db/schema");
  const api = local("@/lib/server/orders/walk-in");
  await api.createWalkInSale({
    saleKey: randomUUID(),
    items: [{ id: product.id, quantity: 3, tax: false }],
    payments: [{ method: "etransfer", amountCents: 3000 }],
  }, "admin-1");
  const order = writes.find((entry) => entry.table === schema.orders).value;
  const item = writes.find((entry) => entry.table === schema.orderItems).value;
  assert.equal(order.paymentMethod, "etransfer");
  assert.equal(order.source, "walk-in");
  assert.equal(item.trackInventory, false);
  assert.equal(writes.some((entry) => entry.table === schema.inventoryAdjustments), false);
  assert.equal(updates.length, 0);
  await api.createWalkInSale({
    saleKey: randomUUID(),
    items: [{ id: product.id, quantity: 1, tax: false }],
    payments: [{ method: "card", amountCents: 1000 }],
    paymentNote: "Terminal 1",
  }, "admin-1");
  const cardOrder = writes.filter((entry) => entry.table === schema.orders).at(-1).value;
  const cardPayment = writes.filter((entry) => entry.table === schema.orderPayments).at(-1).value;
  assert.equal(cardOrder.paymentProvider, "card-machine");
  assert.equal(cardOrder.providerPaymentId, null);
  assert.equal(cardPayment.method, "card");
  assert.equal(cardPayment.providerPaymentId, null);
  assert.equal(cardPayment.note, "Terminal 1");
});

test("in-store product search allows a signed-in GET without an Origin header", async () => {
  const { GET } = createLoader({
    "@/lib/server/admin-auth": { getCurrentAdmin: async () => ({ id: "admin-1", role: "staff" }) },
    "@/lib/server/orders/walk-in": { searchWalkInProducts: async (query) => [{ id: "case-1", name: query }] },
  })("@/app/api/admin/sales/products/route");
  const response = await GET(new Request("http://localhost:3000/api/admin/sales/products?q=case"));
  assert.equal(response.status, 200);
  const body = await response.json();
  assert.equal(body.products[0].name, "case");
});

test("in-store quote still rejects a missing Origin header", async () => {
  const { POST } = createLoader({
    "@/lib/server/admin-auth": { getCurrentAdmin: async () => ({ id: "admin-1", role: "admin" }) },
  })("@/app/api/admin/sales/quote/route");
  const response = await POST(new Request("http://localhost:3000/api/admin/sales/quote", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: "{}",
  }));
  assert.equal(response.status, 403);
  const body = await response.json();
  assert.equal(body.message, "Invalid request origin.");
});
