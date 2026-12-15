import { canadianMessages } from "@/lib/address/canada";

const messages: Record<string, string> = {
  "invalid-name": "Enter your name.",
  "invalid-email": "Please enter a valid email address.",
  "invalid-phone": canadianMessages.phone,
  "invalid-password": "Password must be at least 8 characters.",
  "password-mismatch": "Passwords do not match.",
  "password-same": "Choose a different password.",
  "invalid-code": "That code is not correct. Try again.",
  expired: "That code has expired. Request a new one.",
  "too-many": "Too many incorrect codes. Request a new one.",
  cooldown: "A code was just sent. Wait a moment before requesting another.",
  "proof-required": "Verify the email code before changing your password.",
  "not-configured": "The code could not be sent because email delivery is not configured.",
  "email-taken": "An account with this email already exists. Please sign in.",
  "unknown-email": "No account was found with this email. Please create an account first.",
  "wrong-password": "Incorrect password. Please try again.",
  limited: "Too many attempts. Please wait and try again.",
  "invalid-credentials": "Email or password is incorrect.",
  "invalid-address": "Enter a street address, or leave the address blank.",
  "invalid-city": "Enter a city.",
  "invalid-region": canadianMessages.region,
  "invalid-postal": canadianMessages.postal,
  "invalid-country": canadianMessages.country,
  "google-unavailable": "Google sign-in is not available right now. Use email and password.",
  "google-denied": "Google sign-in was cancelled.",
  "google-unverified": "Google did not confirm this email address.",
  "google-conflict": "This email is already linked to a different Google account.",
  unavailable: "Something went wrong. Please try again.",
};

export function customerErrorMessage(code: string | undefined) {
  if (!code) return "";
  return messages[code] ?? messages.unavailable;
}
