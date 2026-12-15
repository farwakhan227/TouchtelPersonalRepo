"use client";

import { PrintInvoiceButton } from "@/components/admin/print-invoice";
import type { InvoiceData } from "@/lib/admin/invoice";
import { useState, type FormEvent, type ReactNode } from "react";

export function RepairUpdateForm({ children, invoice }: { children: ReactNode; invoice: InvoiceData }) {
  const [pending, setPending] = useState(false);

  function submit(event: FormEvent<HTMLFormElement>) {
    if (pending) {
      event.preventDefault();
      return;
    }
    setPending(true);
  }

  return (
    <form className="admin-form no-print" method="post" action="/api/admin/repairs" onSubmit={submit}>
      {children}
      <div className="admin-form-actions">
        <button className="admin-primary" type="submit" disabled={pending}>{pending ? "Saving…" : "Save repair"}</button>
        <PrintInvoiceButton invoice={invoice} label="Print invoice" />
      </div>
    </form>
  );
}
