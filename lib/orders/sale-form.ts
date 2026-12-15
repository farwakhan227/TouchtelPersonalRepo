/** Why Complete sale stays disabled. An empty string means the form can be submitted. */
export function saleCompleteBlock(input: {
  submitting: boolean;
  quoting: boolean;
  planOk: boolean;
  planMessage: string;
  cashReady: boolean;
  received: string;
}) {
  if (input.submitting) return "";
  if (input.quoting) return "Calculating the total.";
  if (!input.planOk) return input.planMessage || "The sale total could not be calculated.";
  if (!input.cashReady) return input.received.trim() ? "Amount received must cover the cash amount." : "Enter the cash amount received.";
  return "";
}

/** Matches the in-store sale server rules for an optional email and phone. */
export function saleContactIssue(email: string, phone: string) {
  const mail = email.trim();
  if (mail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(mail)) return "Enter a valid email address, or leave it blank.";
  const compact = phone.replace(/\s+/g, " ").trim();
  if (!compact) return "";
  const digits = compact.replace(/\D/g, "");
  if (compact.length > 40 || digits.length < 7 || digits.length > 15 || !/^\+?[\d\s().-]+$/.test(compact)) {
    return "Enter a valid phone number, or leave it blank.";
  }
  return "";
}
