"use client";

import {
  AlertDialog,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { useRef, useState, type ReactNode } from "react";

export function AdminConfirmDelete({
  action,
  fields,
  buttonLabel,
  title,
  description,
  confirmLabel = "Confirm",
  backLabel = "Back",
  helpText,
}: {
  action: string;
  fields: Record<string, string>;
  buttonLabel: string;
  title: string;
  description: string;
  confirmLabel?: string;
  backLabel?: string;
  helpText?: ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const formRef = useRef<HTMLFormElement>(null);

  return (
    <>
      {helpText ? <p>{helpText}</p> : null}
      <button className="admin-danger" type="button" onClick={() => setOpen(true)}>
        {buttonLabel}
      </button>
      <AlertDialog open={open} onOpenChange={setOpen}>
        <AlertDialogContent className="admin-confirm-delete-dialog">
          <AlertDialogTitle>{title}</AlertDialogTitle>
          <AlertDialogDescription>{description}</AlertDialogDescription>
          <AlertDialogFooter className="admin-confirm-delete-actions">
            <button className="admin-quiet" type="button" onClick={() => setOpen(false)}>
              {backLabel}
            </button>
            <button
              className="admin-primary"
              type="button"
              onClick={() => formRef.current?.requestSubmit()}
            >
              {confirmLabel}
            </button>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
      <form ref={formRef} method="post" action={action} hidden>
        {Object.entries(fields).map(([name, value]) => (
          <input key={name} type="hidden" name={name} value={value} />
        ))}
      </form>
    </>
  );
}
