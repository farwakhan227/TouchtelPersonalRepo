"use client";

import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";

export function CustomerCreatedDialog({
  open: initiallyOpen,
  customerId,
  customerName,
}: {
  open: boolean;
  customerId: string;
  customerName: string;
}) {
  const router = useRouter();
  const [dismissed, setDismissed] = useState(false);
  const open = initiallyOpen && !dismissed;

  /** Close the popup and stay on the new customer's page without the ?created flag. */
  function viewCustomer() {
    setDismissed(true);
    router.replace(`/admin/customers/${customerId}`);
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!next) viewCustomer();
      }}
    >
      <DialogContent className="sale-created-dialog" onOpenAutoFocus={(event) => event.preventDefault()}>
        <DialogHeader>
          <DialogTitle>Customer added</DialogTitle>
          <DialogDescription>{customerName} was saved. Choose what to do next.</DialogDescription>
        </DialogHeader>
        <DialogFooter className="sale-created-actions">
          <Link className="admin-primary" href="/admin/customers/new">
            Add new customer
          </Link>
          <button className="admin-quiet" type="button" onClick={viewCustomer}>
            View customer
          </button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
