"use client";

import type { ReactNode } from "react";

/** A select that submits its form as soon as the choice changes. */
export function AutoSubmitSelect({ name, defaultValue, children }: { name: string; defaultValue: string; children: ReactNode }) {
  return (
    <select name={name} defaultValue={defaultValue} onChange={(event) => event.currentTarget.form?.requestSubmit()}>
      {children}
    </select>
  );
}
