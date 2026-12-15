import { access, mkdir, readFile, rename, unlink, writeFile } from "node:fs/promises";
import path from "node:path";

export const STORAGE_AREAS = ["products", "categories", "blog", "repairs", "etransfer-proofs"] as const;

export type StorageArea = (typeof STORAGE_AREAS)[number];

const SEGMENT = /^[A-Za-z0-9][A-Za-z0-9._-]{0,180}$/;

export function storageRoot() {
  const configured = process.env.STORAGE_ROOT?.trim();
  if (configured) {
    if (configured.includes("\0")) throw new Error("STORAGE_ROOT is invalid.");
    return path.resolve(configured);
  }
  if (process.env.NODE_ENV === "production") {
    throw new Error("STORAGE_ROOT is required in production.");
  }
  return path.resolve(process.cwd(), "storage");
}

function assertSegment(segment: string) {
  if (
    !segment
    || segment.includes("/")
    || segment.includes("\\")
    || segment.includes("\0")
    || segment.includes("..")
    || path.isAbsolute(segment)
    || segment !== path.basename(segment)
    || !SEGMENT.test(segment)
    || segment.split(".").length > 2
  ) {
    throw new Error("invalid storage name");
  }
}

export function storageSegments(relativePath: string) {
  if (!relativePath || relativePath.startsWith("/") || relativePath.startsWith("\\") || path.isAbsolute(relativePath)) return null;
  const segments = relativePath.split("/");
  if (segments.length === 0 || segments.length > 4) return null;
  try {
    for (const segment of segments) assertSegment(segment);
  } catch {
    return null;
  }
  return segments;
}

export function resolveStoragePath(area: StorageArea, ...segments: string[]) {
  if (!STORAGE_AREAS.includes(area)) throw new Error("invalid storage area");
  if (segments.length === 0) throw new Error("invalid storage path");
  for (const segment of segments) assertSegment(segment);
  const areaRoot = path.resolve(storageRoot(), area);
  const absolute = path.resolve(areaRoot, ...segments);
  const prefix = areaRoot.endsWith(path.sep) ? areaRoot : `${areaRoot}${path.sep}`;
  if (!absolute.startsWith(prefix)) throw new Error("invalid storage path");
  return absolute;
}

export async function storageFileExists(area: StorageArea, segments: string[]) {
  try {
    await access(resolveStoragePath(area, ...segments));
    return true;
  } catch (error) {
    if (error instanceof Error && error.message === "invalid storage name") throw error;
    if (error instanceof Error && error.message === "invalid storage path") throw error;
    if (error instanceof Error && error.message.startsWith("STORAGE_ROOT")) throw error;
    return false;
  }
}

export async function writeStorageFile(area: StorageArea, segments: string[], bytes: Uint8Array) {
  const absolute = resolveStoragePath(area, ...segments);
  await mkdir(path.dirname(absolute), { recursive: true });
  await writeFile(absolute, bytes, { flag: "wx" });
  return segments.join("/");
}

export async function readStorageFile(area: StorageArea, segments: string[]) {
  let absolute: string;
  try {
    absolute = resolveStoragePath(area, ...segments);
  } catch {
    return null;
  }
  try {
    return new Uint8Array(await readFile(absolute));
  } catch {
    return null;
  }
}

export async function deleteStorageFile(area: StorageArea, segments: string[]) {
  let absolute: string;
  try {
    absolute = resolveStoragePath(area, ...segments);
  } catch {
    return;
  }
  await unlink(absolute).catch(() => undefined);
}

export async function moveStorageFile(area: StorageArea, from: string[], to: string[]) {
  const source = resolveStoragePath(area, ...from);
  const destination = resolveStoragePath(area, ...to);
  if (await storageFileExists(area, to)) throw new Error("storage file already exists");
  await mkdir(path.dirname(destination), { recursive: true });
  await rename(source, destination);
  return to.join("/");
}
