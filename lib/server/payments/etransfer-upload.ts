import { hasUnsafeUploadName } from "@/lib/catalog/image-rules";
import { isPaymentEmail, parsePaymentAmountCents, parsePaymentMoment } from "@/lib/payments/etransfer-fields";
import { OrderError } from "@/lib/server/orders/errors";
import { imageKind, proofByteLimit } from "@/lib/server/payments/proof-storage";

export type PreparedEtransfer = {
  senderName: string;
  senderEmail: string;
  amountCents: number;
  referenceNumber: string;
  transferDate: string;
  customerNote: string | null;
  bytes: Uint8Array;
  extension: "jpg" | "png" | "webp";
};

function clean(value: unknown, max: number) {
  return String(value ?? "").replace(/\s+/g, " ").trim().slice(0, max);
}

const checkoutFields = {
  amount: "etransferAmount",
  date: "etransferPaidAt",
  email: "etransferEmail",
  reference: "etransferReference",
  note: "etransferNote",
  proof: "etransferProof",
};

const proofFields = {
  amount: "amount",
  date: "transferDate",
  email: "senderEmail",
  reference: "referenceNumber",
  note: "customerNote",
  proof: "proof",
};

export async function collectEtransferSubmission(
  formData: FormData,
  orderTotalCents: number,
  senderNameOverride?: string,
  source: "checkout" | "proof" = "proof",
): Promise<PreparedEtransfer> {
  const fields = source === "checkout" ? checkoutFields : proofFields;
  const senderName = clean(senderNameOverride ?? formData.get("senderName"), 80);
  const senderEmail = clean(formData.get(fields.email), 120).toLowerCase();
  const referenceNumber = clean(formData.get(fields.reference), 80);
  const note = clean(formData.get(fields.note), 500);
  const amountRaw = clean(formData.get(fields.amount), 20);
  const dateRaw = String(formData.get(fields.date) ?? "").trim().slice(0, 40);
  if (senderName.length < 2) throw new OrderError("proof-fields");
  const cents = amountRaw ? parsePaymentAmountCents(amountRaw) : null;
  if (cents == null || cents !== orderTotalCents) throw new OrderError("etransfer-amount", orderTotalCents);
  const transferDate = dateRaw ? parsePaymentMoment(dateRaw) : null;
  if (!transferDate) throw new OrderError("etransfer-date");
  if (!senderEmail || !isPaymentEmail(senderEmail)) throw new OrderError("etransfer-email");

  const file = formData.get(fields.proof);
  if (!(file instanceof File) || file.size < 1) throw new OrderError("proof-type");
  const filename = file.name.toLowerCase();
  if (hasUnsafeUploadName(file.name) || filename.endsWith(".svg") || file.type === "image/svg+xml") throw new OrderError("proof-type");
  if (file.size > proofByteLimit()) throw new OrderError("proof-size");
  const bytes = new Uint8Array(await file.arrayBuffer());
  if (bytes.byteLength > proofByteLimit()) throw new OrderError("proof-size");
  const extension = imageKind(bytes);
  if (!extension) throw new OrderError("proof-type");
  return {
    senderName,
    senderEmail,
    amountCents: cents,
    referenceNumber,
    transferDate,
    customerNote: note || null,
    bytes,
    extension,
  };
}
