const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function etransferDestination() {
  const email = process.env.ETRANSFER_EMAIL?.trim().toLowerCase() ?? "";
  if (!EMAIL_PATTERN.test(email)) return null;
  return email;
}

export function etransferBusinessName() {
  const name = process.env.ETRANSFER_BUSINESS_NAME?.trim().replace(/\s+/g, " ") ?? "";
  if (name.length < 2 || name.length > 80) return null;
  return name;
}

export function etransferConfig() {
  const email = etransferDestination();
  const businessName = etransferBusinessName();
  if (!email || !businessName) return null;
  return { email, businessName };
}

export class StripeConfigError extends Error {
  constructor() {
    super("Stripe keys must be a matching pair: pk_test_ with sk_test_ or rk_test_, or pk_live_ with sk_live_ or rk_live_.");
    this.name = "StripeConfigError";
  }
}

function stripeMode(secretKey: string, publishableKey: string) {
  const secretMode = secretKey.startsWith("sk_test_") || secretKey.startsWith("rk_test_") ? "test" : secretKey.startsWith("sk_live_") || secretKey.startsWith("rk_live_") ? "live" : "";
  const publishableMode = publishableKey.startsWith("pk_test_") ? "test" : publishableKey.startsWith("pk_live_") ? "live" : "";
  if (!secretMode || secretMode !== publishableMode) throw new StripeConfigError();
  return secretMode as "test" | "live";
}

export function stripeConfig() {
  const secretKey = process.env.STRIPE_SECRET_KEY?.trim() ?? "";
  const publishableKey = process.env.STRIPE_PUBLISHABLE_KEY?.trim() ?? "";
  if (!secretKey && !publishableKey) return null;
  const mode = stripeMode(secretKey, publishableKey);
  return { secretKey, publishableKey, mode };
}

export function emailDeliveryConfig() {
  const from = process.env.EMAIL_FROM?.trim() ?? "";
  const user = process.env.SMTP_USER?.trim() ?? "";
  const password = process.env.SMTP_PASSWORD?.trim() ?? "";
  const host = process.env.SMTP_HOST?.trim() || "smtp.titan.email";
  const port = Number(process.env.SMTP_PORT || 465);
  if (!from || !user || !password || !host || !Number.isInteger(port) || port < 1 || port > 65535) return null;
  return { host, port, user, password, from, secure: port === 465 };
}

/** Names (never values) of email settings that are missing or invalid. For logs and diagnostics. */
export function emailConfigProblems() {
  const problems: string[] = [];
  if (!process.env.EMAIL_FROM?.trim()) problems.push("EMAIL_FROM is empty");
  if (!process.env.SMTP_USER?.trim()) problems.push("SMTP_USER is empty");
  if (!process.env.SMTP_PASSWORD?.trim()) problems.push("SMTP_PASSWORD is empty");
  const port = Number(process.env.SMTP_PORT || 465);
  if (!Number.isInteger(port) || port < 1 || port > 65535) problems.push("SMTP_PORT is not a valid port");
  return problems;
}

export function paymentAvailability() {
  const stripe = stripeConfig();
  return {
    etransfer: Boolean(etransferConfig()),
    card: Boolean(stripe),
    stripePublishableKey: stripe?.publishableKey ?? null,
  };
}
