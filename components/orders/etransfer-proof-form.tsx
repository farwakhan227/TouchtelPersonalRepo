"use client";

import { useState } from "react";
import { checkoutErrorMessage } from "@/lib/orders/messages";
import { etransferAmountMessage, parsePaymentAmountCents, paymentDateMax } from "@/lib/payments/etransfer-fields";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";

export function EtransferProofForm({
  orderNumber,
  label,
  defaultEmail = "",
  totalCents,
}: {
  orderNumber: string;
  label: string;
  defaultEmail?: string;
  totalCents: number;
}) {
  const [open, setOpen] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    setPending(true);
    setError("");
    try {
      const form = new FormData(event.currentTarget);
      const cents = parsePaymentAmountCents(String(form.get("amount") ?? ""));
      if (cents !== totalCents) {
        setError(etransferAmountMessage(totalCents));
        setPending(false);
        return;
      }
      const response = await fetch(`/api/orders/${encodeURIComponent(orderNumber)}/etransfer-proof`, {
        method: "POST",
        body: form,
      });
      const body = (await response.json().catch(() => null)) as { error?: string; totalCents?: number } | null;
      if (!response.ok) {
        const code = response.status === 413 ? "proof-size" : body?.error || "proof-unavailable";
        setError(code === "etransfer-amount" ? etransferAmountMessage(body?.totalCents ?? totalCents) : checkoutErrorMessage(code));
        setPending(false);
        return;
      }
      window.location.reload();
    } catch {
      setError(checkoutErrorMessage("proof-unavailable"));
      setPending(false);
    }
  }

  return (
    <>
      <button className="button" type="button" onClick={() => setOpen(true)}>{label}</button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Submit E-Transfer proof</DialogTitle>
            <DialogDescription>
              Do not upload a bank password, online banking login, full account number, PIN, or security answers. A screenshot of the sent transfer is enough.
            </DialogDescription>
          </DialogHeader>
          <form className="proof-form" onSubmit={submit}>
            <label>Sender / account holder name<input name="senderName" required minLength={2} maxLength={80} autoComplete="name" /></label>
            <label>Payment email *<input name="senderEmail" type="email" required maxLength={120} defaultValue={defaultEmail} autoComplete="email" /></label>
            <label>Amount paid (CAD) *
              <input name="amount" inputMode="decimal" required defaultValue={`${Math.floor(totalCents / 1000)}.${String(totalCents % 1000).padStart(3, "0")}`} />
              <small>{etransferAmountMessage(totalCents)}</small>
            </label>
            <label>Transaction / reference number (optional)<input name="referenceNumber" maxLength={80} /></label>
            <label>Payment date *<input name="transferDate" type="date" required max={paymentDateMax()} /></label>
            <label>Payment note (optional)<textarea name="customerNote" rows={3} maxLength={500} /></label>
            <label>Screenshot (JPG, PNG, or WebP, up to 5 MB)<input name="proof" type="file" accept="image/jpeg,image/png,image/webp,.jpg,.jpeg,.png,.webp" required /></label>
            {error ? <p className="checkout-error" role="alert">{error}</p> : null}
            <DialogFooter>
              <button className="button button-quiet" type="button" onClick={() => setOpen(false)}>Cancel</button>
              <button className="button" type="submit" disabled={pending}>{pending ? "Submitting…" : "Submit proof"}</button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </>
  );
}
