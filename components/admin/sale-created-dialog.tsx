"use client";

import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";

export function SaleCreatedDialog({
  orderId,
  open,
  onAddNewSale,
}: {
  orderId: string | null;
  open: boolean;
  onAddNewSale: () => void;
}) {
  if (!orderId) return null;
  const printHref = `/admin/orders/${orderId}?print=1`;

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!next) onAddNewSale();
      }}
    >
      <DialogContent className="sale-created-dialog" onOpenAutoFocus={(event) => event.preventDefault()}>
        <DialogHeader>
          <DialogTitle>Sale created</DialogTitle>
          <DialogDescription>Choose what to do next with this in-store sale.</DialogDescription>
        </DialogHeader>
        <DialogFooter className="sale-created-actions">
          <button className="admin-primary" type="button" onClick={onAddNewSale}>
            Add new sale
          </button>
          <a className="admin-quiet" href={printHref}>
            Print invoice
          </a>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
