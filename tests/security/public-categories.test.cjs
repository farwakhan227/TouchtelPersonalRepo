const { describe, it } = require("node:test");
const assert = require("node:assert/strict");
const path = require("node:path");
const { pathToFileURL } = require("node:url");

async function load() {
  const root = path.resolve(__dirname, "../..");
  try {
    return await import(path.join(root, "lib/catalog/public-categories.ts"));
  } catch {
    return import(pathToFileURL(path.join(root, "lib/catalog/public-categories.ts")).href);
  }
}

describe("public categories", async () => {
  const {
    isHiddenPublicCategory,
    displayCategoryName,
    publicCategorySlug,
    presentPublicCategory,
    resolvePublicCategory,
  } = await load();

  it("hides junk categories", () => {
    assert.equal(isHiddenPublicCategory("General/Other Item", "general-other-item"), true);
    assert.equal(isHiddenPublicCategory("Other", "other"), true);
    assert.equal(isHiddenPublicCategory("Streaming Service", "streamingservice"), true);
    assert.equal(isHiddenPublicCategory("Cell Phone plans and Services", "cellphoneplansandservices"), true);
    assert.equal(isHiddenPublicCategory("Software Adjustment Services", "softwareadjustmentservices"), true);
    assert.equal(isHiddenPublicCategory("Phones", "phones"), false);
  });

  it("fixes Apple capitalization and hyphenated slugs", () => {
    assert.equal(displayCategoryName("Iphone Repair", "iphonerepair"), "iPhone Repair");
    assert.equal(publicCategorySlug("Iphone Repair", "iphonerepair"), "iphone-repair");
    assert.equal(displayCategoryName("Ipad/Tablet", "ipadtablet"), "iPad/Tablet");
    assert.equal(publicCategorySlug("Ipad/Tablet Accessories", "ipadtabletaccessories"), "ipad-tablet-accessories");
  });

  it("resolvePublicCategory accepts legacy compact slugs", () => {
    const categories = [
      presentPublicCategory({ id: "1", name: "Iphone Repair", slug: "iphonerepair", imageUrl: null }),
    ];
    assert.equal(categories[0].slug, "iphone-repair");
    assert.equal(resolvePublicCategory("iphonerepair", categories), "iphone-repair");
    assert.equal(resolvePublicCategory("iphone-repair", categories), "iphone-repair");
  });
});
