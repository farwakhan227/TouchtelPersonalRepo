const assert = require("node:assert/strict");
const { test } = require("node:test");
const { createLoader } = require("./loader.cjs");

const load = createLoader();
const crop = load("@/lib/catalog/image-crop");

test("product image crop stays square and inside the photo", () => {
  const scale = crop.imageCoverScale(800, 400, 320, 320);
  assert.equal(scale, 320 / 400);
  const offset = crop.clampImageOffset(-40, 800 * scale, 320);
  const source = crop.cropSourceRect({
    offsetX: offset,
    offsetY: 0,
    scale,
    frameWidth: 320,
    frameHeight: 320,
    imageWidth: 800,
    imageHeight: 400,
  });
  assert.ok(source.x >= 0);
  assert.ok(source.y >= 0);
  assert.ok(source.x + source.width <= 800);
  assert.ok(source.y + source.height <= 400);
  assert.equal(Math.round(source.width), Math.round(source.height));
  const output = crop.outputCropSize(source.width, source.height);
  assert.equal(output.width, output.height);
  assert.ok(output.width <= 1200);
});

test("cropped upload names keep jpg, png, and webp", () => {
  assert.equal(crop.croppedUploadName("Phone Photo.JPEG", "image/jpeg"), "Phone-Photo.jpeg");
  assert.equal(crop.croppedUploadName("shot.png", "image/png"), "shot.png");
  assert.equal(crop.croppedUploadName("hero.webp", "image/webp"), "hero.webp");
  assert.equal(crop.croppedUploadName("../odd name.png", "image/png"), "odd-name.png");
});
