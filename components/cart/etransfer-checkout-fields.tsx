"use client";

import { useEffect, useState } from "react";
import { formatCents } from "@/lib/catalog/cart-item";
import { paymentDateTimeLocalMax, type EtransferFieldErrors } from "@/lib/payments/etransfer-fields";

export function EtransferCheckoutFields({
  totalCents,
  defaultEmail,
  errors,
}: {
  totalCents: number;
  defaultEmail: string;
  errors: EtransferFieldErrors;
}) {
  const dollars = `${Math.floor(totalCents / 1000)}.${String(totalCents % 1000).padStart(3, "0")}`;
  const [amount, setAmount] = useState(dollars);
  const [fileName, setFileName] = useState("");
  const [preview, setPreview] = useState<string | null>(null);

  useEffect(() => {
    setAmount(dollars);
  }, [dollars]);

  useEffect(() => {
    return () => {
      if (preview) URL.revokeObjectURL(preview);
    };
  }, [preview]);

  return (
    <section className="etransfer-checkout" aria-labelledby="etransfer-payment-heading">
      <h3 id="etransfer-payment-heading">E-Transfer payment details</h3>
      <p className="commerce-muted">
        Please enter the details of the E-Transfer you sent. Your payment amount must exactly match the order total. Your order will remain pending until the payment is reviewed and approved.
      </p>
      <label>
        Amount paid (CAD) *
        <input name="etransferAmount" inputMode="decimal" required value={amount} onChange={(event) => setAmount(event.target.value)} autoComplete="off" />
        <small>Order total: {formatCents(totalCents)} CAD</small>
        {errors.amount ? <span className="field-error">{errors.amount}</span> : null}
      </label>
      <label>
        Payment date *
        <input name="etransferPaidAt" type="datetime-local" required max={paymentDateTimeLocalMax()} />
        {errors.date ? <span className="field-error">{errors.date}</span> : null}
      </label>
      <label>
        Payment email *
        <input name="etransferEmail" type="email" required maxLength={120} defaultValue={defaultEmail} autoComplete="email" />
        {errors.email ? <span className="field-error">{errors.email}</span> : null}
      </label>
      <label>
        Payment proof *
        <input
          name="etransferProof"
          type="file"
          required
          accept="image/jpeg,image/png,image/webp,.jpg,.jpeg,.png,.webp"
          onChange={(event) => {
            const file = event.target.files?.[0] ?? null;
            setFileName(file?.name ?? "");
            setPreview((current) => {
              if (current) URL.revokeObjectURL(current);
              return file && file.type.startsWith("image/") ? URL.createObjectURL(file) : null;
            });
          }}
        />
        {fileName ? <small>Selected file: {fileName}</small> : null}
        {preview ? <img className="proof-preview" src={preview} alt="Selected E-Transfer payment proof" /> : null}
        {errors.proof ? <span className="field-error">{errors.proof}</span> : null}
      </label>
      <label>
        Transaction / reference number (optional)
        <input name="etransferReference" maxLength={80} autoComplete="off" />
      </label>
      <label>
        Payment note (optional)
        <textarea name="etransferNote" rows={3} maxLength={500} />
      </label>
    </section>
  );
}
