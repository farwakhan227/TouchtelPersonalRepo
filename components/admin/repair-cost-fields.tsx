"use client";

import { RepairPaymentFields } from "@/components/admin/repair-payment-fields";
import { calculateRepairTax, formatTaxRate, type RepairTaxMode } from "@/lib/repairs/tax";
import { centsToInput } from "@/lib/server/catalog/text";
import { useState } from "react";

type PaymentMode = "cash" | "card" | "etransfer" | "split";
type PaymentMethod = "cash" | "card" | "etransfer";

/** Two decimals, like the sale page: a third decimal digit cannot be typed. */
function isTwoDecimalDraft(value: string) {
  return value === "" || /^\d*\.?\d{0,2}$/.test(value);
}

function toMills(value: string) {
  if (!/^\d+(\.\d{1,2})?$/.test(value.trim())) return null;
  const [whole, fraction = ""] = value.trim().split(".");
  return Number(whole) * 1000 + Number(fraction.padEnd(2, "0")) * 10;
}

function money(mills: number | null) {
  return mills == null ? "" : centsToInput(mills).replace(/0$/, "");
}

export function RepairCostFields({
  repairCostCents,
  taxMode,
  rateBps,
  paidDate,
  maxPaidDate,
  paymentMode,
  paymentNote,
  payments,
}: {
  repairCostCents: number | null;
  taxMode: RepairTaxMode | null;
  rateBps: number;
  paidDate: string | null;
  maxPaidDate: string;
  paymentMode: PaymentMode | null;
  paymentNote: string | null;
  payments: { method: PaymentMethod; amountCents: number }[];
}) {
  const [cost, setCost] = useState(money(repairCostCents));
  const [chosenMode, setChosenMode] = useState<RepairTaxMode>(taxMode ?? "add");
  const [payMode, setPayMode] = useState<PaymentMode | null>(paymentMode);

  // Card payments already include tax, so the amount is always treated as tax included.
  const cardLocked = payMode === "card";
  const mode: RepairTaxMode = cardLocked ? "included" : chosenMode;
  const costMills = toMills(cost);
  const result = costMills != null ? calculateRepairTax(costMills, mode, rateBps) : null;
  const fixed = (mills: number | undefined) => (mills == null ? "" : (mills / 1000).toFixed(2));

  return (
    <>
      <div className="in-store-sale repair-payment-host">
        <label className="in-store-section">
          Repair cost (CAD)
          <input
            name="repairCost"
            inputMode="decimal"
            value={cost}
            onChange={(event) => { if (isTwoDecimalDraft(event.target.value)) setCost(event.target.value); }}
            placeholder="0.00"
          />
        </label>
        <fieldset className="in-store-section">
          <legend>Tax calculation</legend>
          <div className="in-store-payments">
            <label className={cardLocked ? "is-disabled" : undefined} aria-disabled={cardLocked || undefined} title={cardLocked ? "Not available for Card machine payments" : undefined}>
              <input type="radio" name="taxMode" value="add" checked={mode === "add"} disabled={cardLocked} onChange={() => setChosenMode("add")} />
              Add tax
            </label>
            <label>
              <input type="radio" name="taxMode" value="included" checked={mode === "included"} onChange={() => setChosenMode("included")} />
              Tax included
            </label>
          </div>
          {cardLocked ? <p>Card machine amounts already include tax, so this is treated as tax included.</p> : null}
        </fieldset>
        <div className="admin-form-grid">
          <label>Tax rate <input value={formatTaxRate(rateBps)} readOnly className="admin-readonly" /></label>
          <label>Tax amount (CAD) <input value={fixed(result?.taxCents)} readOnly className="admin-readonly" placeholder="0.00" /></label>
        </div>
        {mode === "included" ? (
          <div className="admin-form-grid">
            <label>Subtotal (CAD) <input value={fixed(result?.subtotalCents)} readOnly className="admin-readonly" placeholder="0.00" /></label>
            <label>Final cost (CAD) <input value={fixed(result?.finalCents)} readOnly className="admin-readonly admin-final-included" placeholder="0.00" /></label>
          </div>
        ) : (
          <label>Final cost (CAD) <input value={fixed(result?.finalCents)} readOnly className="admin-readonly" placeholder="0.00" /></label>
        )}
      </div>
      <label>
        Payment date
        {/* Defaults to today. The server only keeps a new date once a payment is recorded. */}
        <input name="paidDate" type="date" max={maxPaidDate} defaultValue={paidDate ?? maxPaidDate} />
      </label>
      <RepairPaymentFields
        finalCostCents={result?.finalCents ?? null}
        paymentMode={paymentMode}
        paymentNote={paymentNote}
        payments={payments}
        onModeChange={setPayMode}
      />
    </>
  );
}
