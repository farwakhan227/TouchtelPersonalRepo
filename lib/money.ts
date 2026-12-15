/** Integer money unit: 1 dollar = 1000 (3 decimal places). Column names still say "cents". */
export const MONEY_SCALE = 1000;

/** True while the user is still typing a money value (allows "", "12.", "12.1"). */
export function isMoneyDraft(value: string) {
  return value.trim() === "" || /^\d*\.?\d{0,3}$/.test(value.trim());
}

/**
 * Parse dollars with up to 3 decimals into millicents.
 * Empty → 0 by default (payment fields). Pass `{ emptyAsZero: false }` for line editors.
 */
export function parseMoney(value: string, options?: { emptyAsZero?: boolean }): number | null {
  const text = value.trim();
  if (!text) return options?.emptyAsZero === false ? null : 0;
  if (text === "." || text.endsWith(".")) return null;
  if (!/^\d+(\.\d{1,3})?$/.test(text)) return null;
  const [whole, fraction = ""] = text.split(".");
  const mills = Number(whole) * MONEY_SCALE + Number(fraction.padEnd(3, "0").slice(0, 3));
  return Number.isSafeInteger(mills) ? mills : null;
}

/** Compact input value: 30, 30.5, 30.125 — not forced 30.000. */
export function moneyToInput(mills: number | null): string {
  if (mills == null) return "";
  const sign = mills < 0 ? "-" : "";
  const n = Math.abs(Math.trunc(mills));
  const whole = Math.floor(n / MONEY_SCALE);
  const frac = String(n % MONEY_SCALE).padStart(3, "0").replace(/0+$/, "");
  return frac ? `${sign}${whole}.${frac}` : `${sign}${whole}`;
}

/** CAD display with up to 3 fraction digits. */
export function formatMoneyAmount(mills: number) {
  return new Intl.NumberFormat("en-CA", {
    style: "currency",
    currency: "CAD",
    minimumFractionDigits: 2,
    maximumFractionDigits: 3,
  }).format(mills / MONEY_SCALE);
}

/**
 * Tax on a pre-tax subtotal at `taxRate` basis points (1300 = 13%).
 * Truncates to the millicent — no half-up rounding past 3 decimals.
 */
export function taxOnSubtotal(subtotalMills: number, taxRateBps: number) {
  if (!Number.isSafeInteger(subtotalMills) || !Number.isSafeInteger(taxRateBps)) return 0;
  if (subtotalMills < 1 || taxRateBps < 1) return 0;
  return Number((BigInt(subtotalMills) * BigInt(taxRateBps)) / BigInt(10000));
}

/** Stripe CAD amounts are 2-decimal cents. */
export function toStripeCents(mills: number) {
  if (!Number.isSafeInteger(mills) || mills < 0) return 0;
  return Number(BigInt(mills) / BigInt(10));
}
