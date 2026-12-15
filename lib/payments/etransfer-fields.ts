import { formatTorontoDateTimeLocal, parseTorontoDateTimeLocal, torontoToday } from "@/lib/admin/calendar-date";
import { hasUnsafeUploadName } from "@/lib/catalog/image-rules";

export const PROOF_MAX_BYTES = 5 * 1024 * 1024;
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function parsePaymentAmountCents(value: string): number | null {
  const cleaned = value.replace(/[$,\s]/g, "");
  const match = /^(\d+)(?:\.(\d{1,3}))?$/.exec(cleaned);
  if (!match) return null;
  const dollars = Number(match[1]);
  const fraction = Number((match[2] ?? "").padEnd(3, "0").slice(0, 3));
  if (!Number.isSafeInteger(dollars) || !Number.isSafeInteger(fraction)) return null;
  const cents = dollars * 1000 + fraction;
  if (!Number.isSafeInteger(cents) || cents < 1 || cents > 100_000_000) return null;
  return cents;
}

export function etransferAmountMessage(totalCents: number) {
  const formatted = new Intl.NumberFormat("en-CA", {
    style: "currency",
    currency: "CAD",
    minimumFractionDigits: 2,
    maximumFractionDigits: 3,
  }).format(totalCents / 1000);
  return `Amount paid must match the order total of ${formatted}.`;
}

export function isPaymentEmail(value: string) {
  return EMAIL_PATTERN.test(value.trim().toLowerCase());
}

export function paymentDateTimeLocalMax(now = Date.now()) {
  return formatTorontoDateTimeLocal(new Date(now).toISOString());
}

/** Store-local calendar day (America/Toronto) for date-only payment inputs. */
export function paymentDateMax(now = Date.now()) {
  return torontoToday(new Date(now));
}

export function parsePaymentMoment(value: string, now = Date.now()): string | null {
  const trimmed = value.trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) {
    const parsed = new Date(`${trimmed}T00:00:00Z`);
    if (Number.isNaN(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== trimmed) return null;
    if (Number(trimmed.slice(0, 4)) < 2020) return null;
    const latest = [torontoToday(new Date(now)), new Date(now).toISOString().slice(0, 10)].sort().at(-1) ?? trimmed;
    if (trimmed > latest) return null;
    return trimmed;
  }
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(trimmed)) return null;
  const iso = parseTorontoDateTimeLocal(trimmed);
  if (!iso) return null;
  const instant = new Date(iso);
  if (instant.getUTCFullYear() < 2020) return null;
  if (instant.getTime() > now + 60_000) return null;
  return iso;
}

export type EtransferFieldErrors = Partial<Record<"amount" | "date" | "email" | "proof", string>>;

export function validateEtransferDraft(input: {
  amount: string;
  paidAt: string;
  email: string;
  proof: File | null;
  totalCents: number;
  now?: number;
}): EtransferFieldErrors {
  const errors: EtransferFieldErrors = {};
  const cents = parsePaymentAmountCents(input.amount);
  if (!input.amount.trim() || cents == null || cents !== input.totalCents) {
    errors.amount = etransferAmountMessage(input.totalCents);
  }
  if (!input.paidAt.trim() || !parsePaymentMoment(input.paidAt, input.now)) {
    errors.date = input.paidAt.trim() ? "Payment date cannot be in the future." : "Enter the payment date.";
  }
  if (!isPaymentEmail(input.email)) errors.email = "Enter the email address used to send the E-Transfer.";
  const proofError = proofFileError(input.proof);
  if (proofError) errors.proof = proofError;
  return errors;
}

export function proofFileError(file: File | null) {
  if (!file || file.size < 1) return "Upload a JPG, PNG, or WebP screenshot of the E-Transfer.";
  if (hasUnsafeUploadName(file.name) || file.type === "image/svg+xml") return "Upload a JPG, PNG, or WebP image. SVG files are not accepted.";
  if (file.size > PROOF_MAX_BYTES) return "That image is larger than 5 MB. Choose a smaller screenshot.";
  return "";
}
