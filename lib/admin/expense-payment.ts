export const expensePaymentMethods = ["cash", "card", "etransfer", "split"] as const;
export type ExpensePaymentMethod = (typeof expensePaymentMethods)[number];

export const expensePaymentLabels: Record<ExpensePaymentMethod, string> = {
  cash: "Cash",
  card: "Card machine",
  etransfer: "E-Transfer",
  split: "Split payment",
};

export function isExpensePaymentMethod(value: unknown): value is ExpensePaymentMethod {
  return typeof value === "string" && (expensePaymentMethods as readonly string[]).includes(value);
}
