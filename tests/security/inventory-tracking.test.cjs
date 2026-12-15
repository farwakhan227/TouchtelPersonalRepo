const assert = require("node:assert/strict");
const { test } = require("node:test");
const { randomUUID } = require("node:crypto");
const { createLoader } = require("./loader.cjs");

function checkout(product) {
  const load = createLoader({
    "@/db": { getDb: () => ({ select: () => ({ from: () => ({ where: async () => [product] }) }) }) },
    "@/lib/server/catalog/settings": { deliverySettings: async () => ({ freeShippingThresholdCents: 5000, deliveryFeeCents: 0, deliveryRuleEnabled: false }) },
    "@/lib/server/vouchers": { normalizeVoucherCode: (code) => code, findVoucher: async () => null },
  });
  return load("@/lib/server/orders/checkout").loadCheckout({
    items: [{ id: product.id, quantity: 2 }],
    customerName: "Inventory Customer",
    email: "inventory@example.com",
    phone: "4165550100",
    addressLine1: "123 Main Street",
    city: "Toronto",
    region: "ON",
    postalCode: "M5V 2T6",
    country: "Canada",
    paymentMethod: "cod",
    checkoutKey: randomUUID(),
  });
}

const product = { id: "tracked-product", published: true, archivedAt: null, stockQuantity: 1, priceCents: 1000, taxRate: 0, taxIncluded: false };

test("tracked products still reject a sale that exceeds stock", async () => {
  await assert.rejects(checkout({ ...product, trackInventory: true }), (error) => error.code === "insufficient-stock");
  await assert.rejects(checkout(product), (error) => error.code === "insufficient-stock");
});

test("products that do not track inventory can be sold without stock", async () => {
  const priced = await checkout({ ...product, trackInventory: false });
  assert.equal(priced.charges.totalCents, 2000);
});
