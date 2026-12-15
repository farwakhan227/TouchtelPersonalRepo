/** Friendly message for the first invalid required field in a form. */
export function firstInvalidFieldMessage(form: HTMLFormElement): string {
  const field = form.querySelector(":invalid") as
    | (HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement)
    | null;
  if (!field) return "Fill in the required fields.";

  const label = field.closest("label");
  const labelText = label
    ? Array.from(label.childNodes)
        .filter((node) => node.nodeType === Node.TEXT_NODE)
        .map((node) => node.textContent?.replace(/\*/g, "").trim())
        .filter(Boolean)
        .join(" ")
        .replace(/\s+/g, " ")
        .trim()
    : "";

  const name = labelText || field.getAttribute("aria-label") || field.name || "this field";
  if (field.validity.valueMissing) return `Enter the ${name.toLowerCase()}.`;
  if (field.validity.tooShort) return `${name} is too short.`;
  if (field.validity.typeMismatch) return `Enter a valid ${name.toLowerCase()}.`;
  if (field.validity.rangeUnderflow || field.validity.rangeOverflow) return `Enter a valid ${name.toLowerCase()}.`;
  if (field.validity.patternMismatch) return `Enter a valid ${name.toLowerCase()}.`;
  return field.validationMessage || `Check the ${name.toLowerCase()}.`;
}

export function focusFirstInvalidField(form: HTMLFormElement) {
  const field = form.querySelector(":invalid") as HTMLElement | null;
  field?.focus?.();
}
