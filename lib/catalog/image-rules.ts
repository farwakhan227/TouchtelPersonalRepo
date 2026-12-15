export const MAX_PRODUCT_IMAGES = 12;
export const MAX_IMAGE_BYTES = 5 * 1024 * 1024;

const FILENAME = /^[a-z0-9]+(?:-[a-z0-9]+)*-\d{2}-\d+-[a-f0-9]{8}\.(jpg|png|webp)$/;

export type ImageExtension = "jpg" | "png" | "webp";

export function sniffImage(bytes: Uint8Array): ImageExtension | null {
  if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return "jpg";
  if (
    bytes.length >= 8 &&
    bytes[0] === 0x89 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x4e &&
    bytes[3] === 0x47 &&
    bytes[4] === 0x0d &&
    bytes[5] === 0x0a &&
    bytes[6] === 0x1a &&
    bytes[7] === 0x0a
  ) {
    return "png";
  }
  if (
    bytes.length >= 12 &&
    bytes[0] === 0x52 &&
    bytes[1] === 0x49 &&
    bytes[2] === 0x46 &&
    bytes[3] === 0x46 &&
    bytes[8] === 0x57 &&
    bytes[9] === 0x45 &&
    bytes[10] === 0x42 &&
    bytes[11] === 0x50
  ) {
    return "webp";
  }
  return null;
}

export function isSafeProductFilename(filename: string) {
  return FILENAME.test(filename);
}

export function extensionForUpload(type: string, filename: string): ImageExtension | null {
  const lowerName = filename.toLowerCase();
  if (hasUnsafeUploadName(filename)) return null;
  if (type === "image/svg+xml" || lowerName.endsWith(".svg")) return null;
  if (type === "image/jpeg" || lowerName.endsWith(".jpg") || lowerName.endsWith(".jpeg")) return "jpg";
  if (type === "image/png" || lowerName.endsWith(".png")) return "png";
  if (type === "image/webp" || lowerName.endsWith(".webp")) return "webp";
  return null;
}

export function hasUnsafeUploadName(filename: string) {
  const name = filename.trim().toLowerCase();
  if (!name || name.includes("..") || name.includes("/") || name.includes("\\") || name.includes("\0") || name.startsWith(".")) return true;
  const parts = name.split(".");
  return parts.length !== 2 || !["jpg", "jpeg", "png", "webp"].includes(parts[1] ?? "");
}
