/**
 * Run on the production server from the app folder:
 *   npm run email:test -- you@example.com
 * It reads .env / .env.local (real environment variables win), checks the SMTP
 * login, sends one test email, and prints the exact reason if anything fails.
 * Passwords are never printed.
 */
import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import nodemailer from "nodemailer";
import { emailConfigProblems, emailDeliveryConfig } from "../lib/server/payments/config.ts";

const root = process.cwd();

function loadEnvFile(filename: string) {
  const path = resolve(root, filename);
  if (!existsSync(path)) return;
  for (const line of readFileSync(path, "utf8").split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const separator = trimmed.indexOf("=");
    if (separator === -1) continue;
    const key = trimmed.slice(0, separator).trim();
    let value = trimmed.slice(separator + 1).trim();
    if (
      (value.startsWith("\"") && value.endsWith("\"")) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1);
    }
    if (process.env[key] == null || process.env[key] === "") process.env[key] = value;
  }
}

loadEnvFile(".env");
loadEnvFile(".env.local");

const to = process.argv[2];
if (!to) {
  console.error("Usage: npm run email:test -- recipient@example.com");
  process.exit(1);
}

if (process.env.RESEND_API_KEY && !process.env.SMTP_PASSWORD) {
  console.warn("Note: RESEND_API_KEY is set, but this app sends through SMTP. Resend is not used.");
}

const delivery = emailDeliveryConfig();
if (!delivery) {
  console.error("Email is NOT configured:", emailConfigProblems().join(", "));
  process.exit(1);
}

console.log(`Host: ${delivery.host}:${delivery.port} (secure=${delivery.secure})`);
console.log(`User: ${delivery.user}`);
console.log(`From: ${delivery.from}`);
console.log(`Password length: ${delivery.password.length} characters`);

const transport = nodemailer.createTransport({
  host: delivery.host,
  port: delivery.port,
  secure: delivery.secure,
  auth: { user: delivery.user, pass: delivery.password },
  connectionTimeout: 10_000,
  greetingTimeout: 10_000,
  socketTimeout: 20_000,
});

try {
  await transport.verify();
  console.log("1/2 SMTP connection and login: OK");
  const info = await transport.sendMail({
    from: delivery.from,
    to,
    subject: "TouchTel email test",
    text: "If you can read this, production email is working.",
  });
  console.log("2/2 Test email accepted by the server:", info.response);
  console.log("Accepted:", info.accepted, "Rejected:", info.rejected);
} catch (error) {
  const detail = (error ?? {}) as Record<string, unknown>;
  console.error("FAILED");
  console.error({
    code: detail.code,
    command: detail.command,
    responseCode: detail.responseCode,
    response: detail.response,
    message: detail.message,
  });
  process.exit(1);
}
