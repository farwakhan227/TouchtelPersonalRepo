"use client";

import { useState } from "react";

/** Amount box that allows at most 2 decimal places while typing. `defaultMills` is in the money unit (1 dollar = 1000). */
export function TwoDecimalInput({ name, defaultMills, placeholder }: { name: string; defaultMills: number | null; placeholder?: string }) {
  const [value, setValue] = useState(defaultMills == null ? "" : (Math.round(defaultMills / 10) / 100).toFixed(2));
  return (
    <input
      name={name}
      inputMode="decimal"
      value={value}
      placeholder={placeholder}
      onChange={(event) => {
        if (/^\d*\.?\d{0,2}$/.test(event.target.value)) setValue(event.target.value);
      }}
    />
  );
}
