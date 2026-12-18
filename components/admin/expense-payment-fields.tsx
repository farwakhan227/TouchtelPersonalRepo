"use client";

import { expensePaymentLabels, expensePaymentMethods, type ExpensePaymentMethod } from "@/lib/admin/expense-payment";
import { formatMoneyAmount, moneyToInput, parseMoney } from "@/lib/money";
import { useState } from "react";

/** Typing guard: digits with at most 2 decimals. */
function isCentsDraft(value: string) {
  const text = value.trim();
  return text === "" || /^\d*\.?\d{0,2}$/.test(text);
}

type Split = { cash: string; card: string; etransfer: string };

/**
 * Amount, "Deduct this from total cash balance", payment method and split amounts for the expense form.
 * Renders inside the form's .admin-form-grid. The server rejects a split that does not add up.
 */
export function ExpensePaymentFields({
  amountCents,
  deductFromStats,
  paymentMethod,
  cashCents,
  cardCents,
  etransferCents,
}: {
  amountCents: number | null;
  deductFromStats: boolean;
  paymentMethod: ExpensePaymentMethod;
  cashCents: number;
  cardCents: number;
  etransferCents: number;
}) {
  const [amount, setAmount] = useState(amountCents == null ? "" : moneyToInput(amountCents));
  const [method, setMethod] = useState<ExpensePaymentMethod>(paymentMethod);
  const [split, setSplit] = useState<Split>(() =>
    paymentMethod === "split"
      ? {
          cash: cashCents ? moneyToInput(cashCents) : "",
          card: cardCents ? moneyToInput(cardCents) : "",
          etransfer: etransferCents ? moneyToInput(etransferCents) : "",
        }
      : { cash: "", card: "", etransfer: "" },
  );

  const totalCents = parseMoney(amount, { emptyAsZero: false });
  const parts = [split.cash, split.card, split.etransfer].map((value) => parseMoney(value));
  const enteredCents = parts.some((value) => value == null) ? null : parts.reduce<number>((sum, value) => sum + (value ?? 0), 0);
  const gap = totalCents == null || enteredCents == null ? null : totalCents - enteredCents;
  const splitInvalid = method === "split" && gap !== 0;

  const splitField = (key: keyof Split, label: string, name: string) => (
    <label>
      {label}
      <input
        name={name}
        inputMode="decimal"
        value={split[key]}
        onChange={(event) => {
          if (isCentsDraft(event.target.value)) setSplit((current) => ({ ...current, [key]: event.target.value }));
        }}
        placeholder="0.00"
      />
    </label>
  );

  return (
    <>
      <label>
        Amount (CAD)
        <input
          name="amount"
          inputMode="decimal"
          required
          value={amount}
          onChange={(event) => {
            if (isCentsDraft(event.target.value)) setAmount(event.target.value);
          }}
          placeholder="20.00"
        />
      </label>
      <label className="admin-check expense-deduct-check">
        <input name="deductFromStats" type="checkbox" value="1" defaultChecked={deductFromStats} />
        Deduct this from total cash balance
      </label>
      <fieldset className="field-wide expense-payment">
        <legend>Payment method</legend>
        <div className="in-store-payments">
          {expensePaymentMethods.map((value) => (
            <label key={value}>
              <input type="radio" name="paymentMethod" value={value} checked={method === value} onChange={() => setMethod(value)} />
              {expensePaymentLabels[value]}
            </label>
          ))}
        </div>
        {method === "split" ? (
          <>
            <div className="admin-form-grid expense-split-grid">
              {splitField("cash", "Cash", "splitCash")}
              {splitField("card", "Card machine", "splitCard")}
              {splitField("etransfer", "E-Transfer", "splitEtransfer")}
            </div>
            <p>Total entered: {enteredCents == null ? "—" : formatMoneyAmount(enteredCents)}</p>
            <p className={splitInvalid ? "expense-split-gap" : undefined} role={splitInvalid ? "alert" : undefined}>
              {gap == null ? "Remaining: —" : gap > 0 ? `Remaining: ${formatMoneyAmount(gap)}` : gap < 0 ? `Over by: ${formatMoneyAmount(-gap)}` : "Remaining: $0.00"}
            </p>
          </>
        ) : null}
      </fieldset>
    </>
  );
}
