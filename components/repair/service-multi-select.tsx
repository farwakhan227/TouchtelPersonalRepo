"use client";

import { useEffect, useId, useRef, useState, type ReactNode } from "react";

export function ServiceMultiSelect({
  options,
  value,
  onChange,
  name = "service",
  label = "Services / issues",
  showLabel = true,
  id,
  invalid = false,
  describedBy,
  placeholder = "Select services",
}: {
  options: readonly string[];
  value: string[];
  onChange: (next: string[]) => void;
  name?: string;
  label?: ReactNode;
  showLabel?: boolean;
  id?: string;
  invalid?: boolean;
  describedBy?: string;
  placeholder?: string;
}) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const listId = useId();
  const summary =
    value.length === 0
      ? placeholder
      : value.length === 1
        ? value[0]
        : `${value.length} services selected`;

  useEffect(() => {
    if (!open) return;
    function onPointerDown(event: MouseEvent) {
      if (!rootRef.current?.contains(event.target as Node)) setOpen(false);
    }
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") setOpen(false);
    }
    document.addEventListener("mousedown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("mousedown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [open]);

  function toggle(option: string) {
    onChange(value.includes(option) ? value.filter((item) => item !== option) : [...value, option]);
  }

  return (
    <div className={`service-multi-select${invalid ? " is-invalid" : ""}`} ref={rootRef}>
      {showLabel ? <span className="service-multi-select-label">{label}</span> : null}
      {value.map((item) => (
        <input key={item} type="hidden" name={name} value={item} />
      ))}
      <button
        type="button"
        id={id}
        className="service-multi-select-trigger"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={listId}
        aria-invalid={invalid || undefined}
        aria-describedby={describedBy}
        onClick={() => setOpen((current) => !current)}
      >
        <span className={value.length ? undefined : "is-placeholder"}>{summary}</span>
        <span className="service-multi-select-caret" aria-hidden="true" />
      </button>
      {open ? (
        <div
          className="service-multi-select-menu"
          id={listId}
          role="listbox"
          aria-multiselectable="true"
          aria-label={typeof label === "string" ? label : "Services"}
        >
          {options.map((option) => {
            const checked = value.includes(option);
            return (
              <label key={option} className={checked ? "is-checked" : undefined} role="option" aria-selected={checked}>
                <input type="checkbox" checked={checked} onChange={() => toggle(option)} />
                <span>{option}</span>
              </label>
            );
          })}
        </div>
      ) : null}
    </div>
  );
}
