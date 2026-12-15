const { describe, it } = require("node:test");
const assert = require("node:assert/strict");
const { createRequire } = require("node:module");
const path = require("node:path");

// Load the TypeScript module via Next/tsx-free strip when available; fall back to dynamic import path.
async function load() {
  const root = path.resolve(__dirname, "../..");
  try {
    return await import(path.join(root, "lib/catalog/product-title.ts"));
  } catch {
    // Some runners need file URL.
    const { pathToFileURL } = require("node:url");
    return import(pathToFileURL(path.join(root, "lib/catalog/product-title.ts")).href);
  }
}

describe("product titles", async () => {
  const { normalizeAppleCasing, buildProductTitle } = await load();

  it("fixes Apple casing", () => {
    assert.equal(normalizeAppleCasing("IPhone 14"), "iPhone 14");
    assert.equal(normalizeAppleCasing("Iphone 11 ProMax"), "iPhone 11 Pro Max");
    assert.equal(normalizeAppleCasing("Macbook Air"), "MacBook Air");
  });

  it("builds unique titles with condition, storage and colour", () => {
    assert.equal(
      buildProductTitle({
        name: "IPhone 14",
        condition: "used",
        detail: "Pre-Owned Apple iPhone 14 - Factory Unlocked - 128 GB Black (Good)",
      }),
      "Used iPhone 14 128GB Black (Unlocked)",
    );
    assert.equal(
      buildProductTitle({
        name: "IPhone 13",
        condition: "used",
        detail: "Apple iPhone 13 256GB Rose – Powerful Performance",
      }),
      "Used iPhone 13 256GB Rose",
    );
    assert.equal(
      buildProductTitle({
        name: "Iphone 11 ProMax",
        condition: "used",
        description: "Apple iPhone 11 Pro Max 256GB Green – Premium Design",
      }),
      "Used iPhone 11 Pro Max 256GB Green",
    );
  });

  it("does not show a colour the product text does not mention", () => {
    assert.equal(
      buildProductTitle({
        name: "Neo-16 Gaming Laptop | I9, 14th Gen 32GB Red",
        condition: "new",
        detail: "Acer Predator Neo 16 | I 14th Gen | 32GB Ram",
        description: "Powered by a 14th Gen Intel Core i9 processor, required for ordered workloads.",
      }),
      "New Neo-16 Gaming Laptop | I9, 14th Gen 32GB",
    );
  });

  it("keeps a colour when the product text mentions it", () => {
    assert.equal(
      buildProductTitle({
        name: "Neo-16 Gaming Laptop | I9, 14th Gen 32GB Red",
        condition: "new",
        description: "Features a red backlit keyboard.",
      }),
      "New Neo-16 Gaming Laptop | I9, 14th Gen 32GB Red",
    );
  });

  it("skips New/Used for services when includeCondition is false", () => {
    assert.equal(
      buildProductTitle({
        name: "Screen Replacement",
        condition: "new",
        includeCondition: false,
      }),
      "Screen Replacement",
    );
    assert.equal(
      buildProductTitle({
        name: "New Virus Clean / Software Adjustment",
        condition: "new",
        includeCondition: false,
      }),
      "Virus Clean / Software Adjustment",
    );
  });

  it("prefixes open-box, mint, refurbished, and for-parts", () => {
    assert.equal(
      buildProductTitle({ name: "iPhone 14 128GB", condition: "open-box" }),
      "Open Box iPhone 14 128GB",
    );
    assert.equal(
      buildProductTitle({ name: "iPhone 13", condition: "mint" }),
      "Mint iPhone 13",
    );
    assert.equal(
      buildProductTitle({ name: "MacBook Air", condition: "refurbished" }),
      "Refurbished MacBook Air",
    );
    assert.equal(
      buildProductTitle({ name: "Galaxy S21", condition: "for-parts" }),
      "For Parts Galaxy S21",
    );
  });
});
