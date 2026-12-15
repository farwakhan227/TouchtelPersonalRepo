const assert = require("node:assert/strict");
const { test } = require("node:test");
const { createLoader } = require("./loader.cjs");

const jpeg = Uint8Array.from([0xff, 0xd8, 0xff, 0xd9]);

function database(rows) {
  const updates = [];
  const inserts = [];
  const db = {
    select() {
      return { from() { return { where() { return { orderBy: async () => rows } } } } };
    },
    update() {
      return { set(value) { updates.push(value); return { where: async () => undefined }; } };
    },
    insert() {
      return { values: async (value) => { inserts.push(value); } };
    },
    delete() {
      return { where: async () => undefined };
    },
  };
  return { db, updates, inserts };
}

test("cropping a saved image replaces that file and keeps its place", async () => {
  const removed = [];
  const existing = {
    id: "img-1",
    imageUrl: "/media/products/phone-01-1700000000000-abcd1234.jpg",
    altText: "Front",
    isPrimary: true,
  };
  const state = database([existing]);
  const images = createLoader({
    "@/db": { getDb: () => state.db },
    "@/lib/server/storage": {
      writeStorageFile: async () => undefined,
      deleteStorageFile: async (_area, segments) => { removed.push(segments[0]); },
    },
  })("@/lib/server/catalog/images");
  const form = new FormData();
  form.set("imagePlan", JSON.stringify([{ kind: "existing", id: "img-1", altText: "Front", isPrimary: true, cropped: true }]));
  form.append("uploads", new File([jpeg], "front.jpg", { type: "image/jpeg" }));
  await images.applyProductImages({ productId: "product-1", slug: "phone", formData: form, redirectTo: "/admin/products/product-1", fallbackAlt: "Phone" });
  assert.equal(state.inserts.length, 0);
  assert.equal(state.updates.length, 1);
  assert.equal(state.updates[0].altText, "Front");
  assert.equal(state.updates[0].isPrimary, true);
  assert.equal(state.updates[0].sortOrder, 0);
  assert.match(state.updates[0].imageUrl, /^\/media\/products\/phone-01-\d+-[a-f0-9]{8}\.jpg$/);
  assert.notEqual(state.updates[0].imageUrl, existing.imageUrl);
  assert.deepEqual(removed, ["phone-01-1700000000000-abcd1234.jpg"]);

  const unchanged = database([existing]);
  const same = createLoader({
    "@/db": { getDb: () => unchanged.db },
    "@/lib/server/storage": { writeStorageFile: async () => { throw new Error("unchanged image should not be stored again"); }, deleteStorageFile: async () => undefined },
  })("@/lib/server/catalog/images");
  const kept = new FormData();
  kept.set("imagePlan", JSON.stringify([{ kind: "existing", id: "img-1", altText: "Front", isPrimary: true }]));
  await same.applyProductImages({ productId: "product-1", slug: "phone", formData: kept, redirectTo: "/admin/products/product-1", fallbackAlt: "Phone" });
  assert.equal(unchanged.updates[0].imageUrl, existing.imageUrl);
  assert.equal(unchanged.updates[0].isPrimary, true);
  assert.equal(unchanged.inserts.length, 0);
});
