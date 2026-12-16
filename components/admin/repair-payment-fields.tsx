"use client";

import { centsToInput, formatCents } from "@/lib/server/catalog/text";
import { useMemo, useState } from "react";

type PaymentMode = "cash" | "card" | "etransfer" | "split";
type PaymentMethod = "cash" | "card" | "etransfer";

function parseDollars(value: string) {
  const trimmed = value.trim();
  if (!trimmed) return 0;
  if (!/^\d+(?:\.\d{1,3})?$/.test(trimmed)) return null;
  const [whole, fraction = ""] = trimmed.split(".");
  const cents = Number(whole) * 1000 + Number(fraction.padEnd(3, "0").slice(0, 3));
  return Number.isSafeInteger(cents) ? cents : null;
}

export function RepairPaymentFields({
  finalCostCents,
  paymentMode,
  paymentNote,
  payments,
  onModeChange,
}: {
  finalCostCents: number | null;
  paymentMode: PaymentMode | null;
  paymentNote: string | null;
  payments: { method: PaymentMethod; amountCents: number }[];
  onModeChange?: (mode: PaymentMode) => void;
}) {
  const initialSplit = useMemo(() => {
    const byMethod = Object.fromEntries(payments.map((row) => [row.method, centsToInput(row.amountCents)])) as Record<PaymentMethod, string>;
    return {
      cash: byMethod.cash ?? "",
      card: byMethod.card ?? "",
      etransfer: byMethod.etransfer ?? "",
    };
  }, [payments]);
  const [mode, setMode] = useState<PaymentMode | "">(paymentMode ?? "");
  const [split, setSplit] = useState(initialSplit);
  const [note, setNote] = useState(paymentNote ?? "");
  const [received, setReceived] = useState("");

  const dueCents = finalCostCents != null && finalCostCents > 0 ? finalCostCents : null;
  const splitCash = parseDollars(split.cash);
  const splitCard = parseDollars(split.card);
  const splitTransfer = parseDollars(split.etransfer);
  const enteredCents =
    splitCash != null && splitCard != null && splitTransfer != null ? splitCash + splitCard + splitTransfer : null;
  const splitGap = enteredCents != null && dueCents != null ? dueCents - enteredCents : null;
  const cashDue = mode === "cash" ? dueCents ?? 0 : mode === "split" ? splitCash ?? 0 : 0;
  const receivedCents = parseDollars(received);
  const changeCents = cashDue > 0 && receivedCents != null && receivedCents >= cashDue ? receivedCents - cashDue : null;

  return (
    <div className="in-store-sale repair-payment-host">
      <fieldset className="in-store-section">
        <legend>Payment</legend>
        <div className="in-store-payments">
          {(["cash", "card", "etransfer", "split"] as const).map((value) => (
            <label key={value}>
              <input
                type="radio"
                name="paymentMode"
                value={value}
                checked={mode === value}
                onChange={() => { setMode(value); onModeChange?.(value); }}
              />
              {value === "cash" ? "Cash" : value === "card" ? "Card machine" : value === "etransfer" ? "E-Transfer" : "Split payment"}
            </label>
          ))}
        </div>
        {mode === "split" ? (
          <>
            <div className="admin-form-grid">
              <label>Cash <input name="paymentCash" inputMode="decimal" value={split.cash} onChange={(event) => setSplit((current) => ({ ...current, cash: event.target.value }))} placeholder="0.00" /></label>
              <label>Card machine <input name="paymentCard" inputMode="decimal" value={split.card} onChange={(event) => setSplit((current) => ({ ...current, card: event.target.value }))} placeholder="0.00" /></label>
              <label>E-Transfer <input name="paymentEtransfer" inputMode="decimal" value={split.etransfer} onChange={(event) => setSplit((current) => ({ ...current, etransfer: event.target.value }))} placeholder="0.00" /></label>
            </div>
            <p>Total entered: {enteredCents == null ? "—" : formatCents(enteredCents)}</p>
            <p>{splitGap == null ? "Remaining: —" : splitGap > 0 ? `Remaining: ${formatCents(splitGap)}` : splitGap < 0 ? `Overpaid: ${formatCents(-splitGap)}` : "Remaining: $0.00"}</p>
            {dueCents == null ? <p>Enter a final cost first so split amounts can be checked.</p> : null}
          </>
        ) : null}
        {mode === "card" && dueCents != null ? <p>Card machine amount: {formatCents(dueCents)}. Take this payment on the shop card terminal.</p> : null}
        {cashDue > 0 ? (
          <div className="in-store-tender">
            <label>Amount received
              <input inputMode="decimal" value={received} onChange={(event) => setReceived(event.target.value)} placeholder="0.00" />
            </label>
            <p>Change to return: {changeCents == null ? "—" : formatCents(changeCents)}</p>
          </div>
        ) : null}
      </fieldset>
      <label className="in-store-section">Internal payment note
        <textarea name="paymentNote" value={note} onChange={(event) => setNote(event.target.value)} maxLength={500} rows={2} placeholder="Optional" />
      </label>
    </div>
  );
}
