/** Repair tax. Money is the project's integer unit (1 dollar = 1000); repair amounts are whole cents, so multiples of 10. */
export type RepairTaxMode = "add" | "included";

export const REPAIR_TAX_MODES: RepairTaxMode[] = ["add", "included"];

export function isRepairTaxMode(value: unknown): value is RepairTaxMode {
  return value === "add" || value === "included";
}

/** Round an amount in the money unit to whole cents (half up) and return it in the money unit. */
export function roundToCents(mills: number) {
  return Math.floor((mills + 5) / 10) * 10;
}

/**
 * Add tax:      200.00 at 13% -> tax 26.00, final 226.00.
 * Tax included: 200.00 at 13% -> subtotal 176.99, tax 23.01, final 200.00.
 * Tax is rounded half up to the cent.
 */
export function calculateRepairTax(costMills: number, mode: RepairTaxMode, rateBps: number) {
  const cost = roundToCents(costMills);
  const cents = cost / 10;
  if (mode === "add") {
    const taxCents = Math.floor((cents * rateBps + 5000) / 10000);
    return { subtotalCents: cost, taxCents: taxCents * 10, finalCents: cost + taxCents * 10 };
  }
  const subtotalCents = Math.floor((cents * 10000 + (10000 + rateBps) / 2) / (10000 + rateBps));
  return { subtotalCents: subtotalCents * 10, taxCents: (cents - subtotalCents) * 10, finalCents: cost };
}

export function formatTaxRate(rateBps: number) {
  const percent = rateBps / 100;
  return `HST — ${Number.isInteger(percent) ? percent : percent.toFixed(2)}%`;
}
