"use client";

import { Eye, EyeOff } from "lucide-react";
import { useState, type ChangeEvent } from "react";

export function PasswordField({
  name,
  autoComplete,
  required,
  maxLength,
  value,
  onChange,
}: {
  name: string;
  autoComplete: string;
  required?: boolean;
  maxLength?: number;
  value?: string;
  onChange?: (event: ChangeEvent<HTMLInputElement>) => void;
}) {
  const [visible, setVisible] = useState(false);
  return (
    <span className="password-field">
      <input name={name} type={visible ? "text" : "password"} autoComplete={autoComplete} required={required} maxLength={maxLength} value={value} onChange={onChange} />
      <button className="password-toggle" type="button" aria-label={visible ? "Hide password" : "Show password"} aria-pressed={visible} onClick={() => setVisible((current) => !current)}>
        {visible ? <EyeOff size={18} aria-hidden="true" /> : <Eye size={18} aria-hidden="true" />}
      </button>
    </span>
  );
}
