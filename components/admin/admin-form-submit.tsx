"use client";

import { firstInvalidFieldMessage, focusFirstInvalidField } from "@/lib/admin/form-block";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { toast } from "sonner";

/** Submit button that looks disabled until required fields are valid; click still explains what’s missing. */
export function AdminFormSubmit({
  children,
  idleLabel,
  busyLabel,
  className = "admin-primary",
  toastId = "admin-form",
}: {
  children?: ReactNode;
  idleLabel?: string;
  busyLabel?: string;
  className?: string;
  toastId?: string;
}) {
  const buttonRef = useRef<HTMLButtonElement>(null);
  const [ready, setReady] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const button = buttonRef.current;
    const form = button?.form;
    if (!form || !button) return;

    const sync = () => setReady(form.checkValidity());
    sync();
    form.addEventListener("input", sync);
    form.addEventListener("change", sync);
    return () => {
      form.removeEventListener("input", sync);
      form.removeEventListener("change", sync);
    };
  }, []);

  useEffect(() => {
    const button = buttonRef.current;
    const form = button?.form;
    if (!form) return;
    const onSubmit = () => setBusy(true);
    form.addEventListener("submit", onSubmit);
    return () => form.removeEventListener("submit", onSubmit);
  }, []);

  const label = children ?? (busy ? busyLabel : idleLabel);
  const blocked = !ready || busy;

  function explainBlock() {
    if (!blocked || busy) return;
    const form = buttonRef.current?.form;
    if (!form) return;
    const message = firstInvalidFieldMessage(form);
    toast.dismiss(toastId);
    toast.error(message, { id: toastId, duration: 6000 });
    focusFirstInvalidField(form);
  }

  return (
    <span className="admin-blocked-submit" onClick={explainBlock}>
      <button
        ref={buttonRef}
        className={className}
        type="submit"
        disabled={blocked}
      >
        {label}
      </button>
    </span>
  );
}
