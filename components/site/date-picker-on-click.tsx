"use client";

import { useEffect } from "react";

const PICKER_TYPES = new Set(["date", "datetime-local", "month", "week", "time"]);

/**
 * App-wide: clicking anywhere in a date / date-time field opens its calendar,
 * not only the small calendar icon at the right end. Mounted once in the root layout,
 * so it covers every page, admin and storefront, including fields added later.
 */
export function DatePickerOnClick() {
  useEffect(() => {
    function open(event: MouseEvent) {
      const target = event.target;
      if (!(target instanceof HTMLInputElement)) return;
      if (!PICKER_TYPES.has(target.type) || target.disabled || target.readOnly) return;
      try {
        target.showPicker?.();
      } catch {
        // Older browsers or a picker that is already open: typing and the icon still work.
      }
    }
    document.addEventListener("click", open);
    return () => document.removeEventListener("click", open);
  }, []);
  return null;
}
