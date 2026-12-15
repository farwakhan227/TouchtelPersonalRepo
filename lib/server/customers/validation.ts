import { normalizeCanadianPhone, normalizeCanadianPostalCode } from "@/lib/address/canada";
import { MIN_PASSWORD_LENGTH } from "@/lib/customer/password";
import { CustomerAuthError } from "@/lib/server/customers/errors";

export function cleanCustomerText(value: unknown, max: number) {
  return String(value ?? "").replace(/\s+/g, " ").trim().slice(0, max);
}

export function requireCustomerText(value: unknown, max: number, minimum: number, code: string) {
  const cleaned = cleanCustomerText(value, max);
  if (cleaned.length < minimum) throw new CustomerAuthError(code);
  return cleaned;
}

export function customerEmail(value: unknown) {
  const email = cleanCustomerText(value, 180).toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new CustomerAuthError("invalid-email");
  return email;
}

export function customerPhone(value: unknown, required: boolean) {
  const phone = cleanCustomerText(value, 40);
  if (!phone && !required) return null;
  const normalized = normalizeCanadianPhone(phone);
  if (!normalized) throw new CustomerAuthError("invalid-phone");
  return normalized;
}

export function customerPassword(value: unknown) {
  const password = String(value ?? "");
  if (password.length < MIN_PASSWORD_LENGTH || password.length > 200) throw new CustomerAuthError("invalid-password");
  return password;
}

export function optionalAddress(value: unknown, max: number, minimum: number, code: string) {
  const cleaned = cleanCustomerText(value, max);
  if (!cleaned) return null;
  if (cleaned.length < minimum) throw new CustomerAuthError(code);
  return cleaned;
}

export function optionalPostal(value: unknown) {
  const postal = cleanCustomerText(value, 20);
  if (!postal) return null;
  const normalized = normalizeCanadianPostalCode(postal);
  if (!normalized) throw new CustomerAuthError("invalid-postal");
  return normalized;
}
