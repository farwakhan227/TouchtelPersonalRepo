"use client";

import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";

export function ProductCreatedDialog({
  open: initiallyOpen,
  mode = "created",
  productId,
}: {
  open: boolean;
  mode?: "created" | "updated";
  productId: string;
}) {
  const router = useRouter();
  const [open, setOpen] = useState(initiallyOpen);
  const isUpdate = mode === "updated";

  useEffect(() => {
    setOpen(initiallyOpen);
  }, [initiallyOpen, mode, productId]);

  /** Close popup but keep the current product form data. */
  function dismissKeepData() {
    setOpen(false);
    router.replace(`/admin/products/${productId}`);
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!next) dismissKeepData();
      }}
    >
      <DialogContent className="sale-created-dialog" onOpenAutoFocus={(event) => event.preventDefault()}>
        <DialogHeader>
          <DialogTitle>{isUpdate ? "Product updated" : "Product added"}</DialogTitle>
          <DialogDescription>
            {isUpdate ? "Your changes were saved. Choose what to do next." : "The product was saved. Choose what to do next."}
          </DialogDescription>
        </DialogHeader>
        <DialogFooter className="sale-created-actions">
          <a className="admin-primary" href="/admin/products/new">
            Add new product
          </a>
          <a className="admin-quiet" href="/admin/products">
            Go to products
          </a>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
