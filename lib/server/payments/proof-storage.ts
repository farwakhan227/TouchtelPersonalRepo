import { PROOF_MAX_BYTES } from "@/lib/payments/etransfer-fields";
import { deleteStorageFile, readStorageFile, storageSegments, writeStorageFile } from "@/lib/server/storage";

export function proofByteLimit() {
  return PROOF_MAX_BYTES;
}

export function imageKind(bytes: Uint8Array): "jpg" | "png" | "webp" | null {
  if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return "jpg";
  if (bytes.length >= 8 && bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47) return "png";
  if (
    bytes.length >= 12
    && bytes[0] === 0x52 && bytes[1] === 0x49 && bytes[2] === 0x46 && bytes[3] === 0x46
    && bytes[8] === 0x57 && bytes[9] === 0x45 && bytes[10] === 0x42 && bytes[11] === 0x50
  ) return "webp";
  return null;
}

export function proofContentType(extension: string) {
  if (extension === "png") return "image/png";
  if (extension === "webp") return "image/webp";
  if (extension === "jpg") return "image/jpeg";
  return null;
}

function storedRelative(orderId: string, submissionId: string, extension: "jpg" | "png" | "webp") {
  if (!/^[A-Za-z0-9-]+$/.test(orderId) || !/^[A-Za-z0-9-]+$/.test(submissionId)) return null;
  return `${orderId}/${submissionId}.${extension}`;
}

export async function saveEtransferProof(orderId: string, submissionId: string, bytes: Uint8Array, extension: "jpg" | "png" | "webp") {
  const relative = storedRelative(orderId, submissionId, extension);
  const segments = relative ? storageSegments(relative) : null;
  if (!relative || !segments) return null;
  try {
    await writeStorageFile("etransfer-proofs", segments, bytes);
    return relative;
  } catch (error) {
    if (error instanceof Error && error.message.startsWith("STORAGE_ROOT")) console.error("STORAGE_ROOT is required in production.");
    return null;
  }
}

export async function readEtransferProof(relativePath: string) {
  const segments = storageSegments(relativePath);
  if (!segments || segments[0] === "pending") return null;
  return readStorageFile("etransfer-proofs", segments);
}

export async function removeEtransferProof(relativePath: string) {
  const segments = storageSegments(relativePath);
  if (!segments) return;
  await deleteStorageFile("etransfer-proofs", segments);
}
