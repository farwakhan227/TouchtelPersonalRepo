export function safeCustomerPath(value: string | null | undefined, fallback = "/account") {
  if (!value) return fallback;
  if (!value.startsWith("/") || value.startsWith("//") || value.includes("\\") || /[\r\n]/.test(value)) return fallback;
  if (value === "/account" || value.startsWith("/account/") || value === "/checkout") return value;
  return fallback;
}
