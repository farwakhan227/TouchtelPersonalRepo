/** Square frame used by shop and home product cards. */
export const PRODUCT_CARD_RATIO = 1;
export const PRODUCT_CROP_MAX_EDGE = 1200;

export function imageCoverScale(imageWidth: number, imageHeight: number, frameWidth: number, frameHeight: number) {
  if (imageWidth < 1 || imageHeight < 1 || frameWidth < 1 || frameHeight < 1) return 1;
  return Math.max(frameWidth / imageWidth, frameHeight / imageHeight);
}

export function clampImageOffset(offset: number, displaySize: number, frameSize: number) {
  const min = frameSize - displaySize;
  if (min >= 0) return min / 2;
  return Math.min(0, Math.max(min, offset));
}

export function cropSourceRect(input: {
  offsetX: number;
  offsetY: number;
  scale: number;
  frameWidth: number;
  frameHeight: number;
  imageWidth: number;
  imageHeight: number;
}) {
  const scale = input.scale > 0 ? input.scale : 1;
  const width = Math.min(input.frameWidth / scale, input.imageWidth);
  const height = Math.min(input.frameHeight / scale, input.imageHeight);
  const x = Math.min(Math.max(0, -input.offsetX / scale), Math.max(0, input.imageWidth - width));
  const y = Math.min(Math.max(0, -input.offsetY / scale), Math.max(0, input.imageHeight - height));
  return { x, y, width, height };
}

export function outputCropSize(sourceWidth: number, sourceHeight: number, maxEdge = PRODUCT_CROP_MAX_EDGE) {
  const edge = Math.max(1, Math.min(maxEdge, Math.round(Math.min(sourceWidth, sourceHeight))));
  return { width: edge, height: Math.round(edge / PRODUCT_CARD_RATIO) };
}

export function croppedUploadName(filename: string, mime: string) {
  const ext = mime === "image/png" ? "png" : mime === "image/webp" ? "webp" : filename.toLowerCase().endsWith(".jpeg") ? "jpeg" : "jpg";
  const base = filename
    .trim()
    .replace(/\.[^.]+$/, "")
    .replace(/[^a-z0-9]+/gi, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 40) || "product";
  return `${base}.${ext}`;
}
