import { and, desc, eq, isNull, ne, sql } from "drizzle-orm";
import { cookies } from "next/headers";
import { getDb } from "@/db";
import { affectedRows } from "@/db/result";
import { customerPasswordOtps, customerSessions, customers } from "@/db/schema";
import { CustomerAuthError } from "@/lib/server/customers/errors";
import { customerEmail, customerPassword } from "@/lib/server/customers/validation";
import { hashPassword, verifyPassword } from "@/lib/server/password";
import { sendTextEmail } from "@/lib/server/mail";
import { emailDeliveryConfig } from "@/lib/server/payments/config";
import { CUSTOMER_SESSION_COOKIE } from "@/lib/server/customer-auth";
import { createSessionToken, hashSessionToken, sessionCookieBase } from "@/lib/server/session";

const OTP_TTL_MS = 10 * 60 * 1000;
const PROOF_TTL_MS = 10 * 60 * 1000;
const RESEND_COOLDOWN_MS = 60 * 1000;
const MAX_ATTEMPTS = 5;

export const CUSTOMER_PASSWORD_PROOF_COOKIE = "customer_password_proof";

export function passwordProofCookieOptions(maxAge = PROOF_TTL_MS / 1000) {
  return { ...sessionCookieBase(), maxAge, path: "/" };
}

export type PasswordOtpRequest =
  | { status: "sent" }
  | { status: "cooldown" }
  | { status: "not-configured"; previewCode?: string }
  | { status: "unavailable" };

export type PasswordOtpVerify =
  | { status: "verified"; proof: string }
  | { status: "invalid" | "expired" | "too-many" | "unavailable" };

function createOtpCode() {
  const limit = 1_000_000;
  const range = 0x1_0000_0000;
  const cutoff = range - (range % limit);
  const bytes = new Uint32Array(1);
  let value = 0;
  do {
    crypto.getRandomValues(bytes);
    value = bytes[0] ?? 0;
  } while (value >= cutoff);
  return String(value % limit).padStart(6, "0");
}

async function sendPasswordCode(email: string, name: string, code: string) {
  const sent = await sendTextEmail(
    email,
    "Your TouchTel password change code",
    `Hello ${name},\n\nYour password change code is: ${code}\n\nThis code expires in 10 minutes. TouchTel will never ask you to share this code with anyone.\n\nIf you did not request a password change, you can ignore this email.`,
  );
  return sent === "sent";
}

export async function requestPasswordChangeOtp(customerId: string): Promise<PasswordOtpRequest> {
  const db = getDb();
  const [customer] = await db
    .select({ id: customers.id, email: customers.email, name: customers.name, active: customers.active })
    .from(customers)
    .where(eq(customers.id, customerId))
    .limit(1);
  if (!customer?.active) return { status: "unavailable" };

  const [pending] = await db
    .select({ id: customerPasswordOtps.id, createdAt: customerPasswordOtps.createdAt })
    .from(customerPasswordOtps)
    .where(and(eq(customerPasswordOtps.customerId, customer.id), isNull(customerPasswordOtps.usedAt), isNull(customerPasswordOtps.verifiedAt)))
    .orderBy(desc(customerPasswordOtps.createdAt))
    .limit(1);
  if (pending && Date.parse(pending.createdAt) > Date.now() - RESEND_COOLDOWN_MS) return { status: "cooldown" };

  const code = createOtpCode();
  const id = crypto.randomUUID();
  const expiresAt = new Date(Date.now() + OTP_TTL_MS).toISOString();
  await db.delete(customerPasswordOtps).where(and(eq(customerPasswordOtps.customerId, customer.id), isNull(customerPasswordOtps.usedAt)));
  await db.insert(customerPasswordOtps).values({
    id,
    customerId: customer.id,
    codeHash: await hashPassword(code),
    attempts: 0,
    expiresAt,
  });

  const delivery = emailDeliveryConfig();
  if (!delivery) {
    if (process.env.NODE_ENV === "production") {
      await db.delete(customerPasswordOtps).where(eq(customerPasswordOtps.id, id));
      return { status: "not-configured" };
    }
    return { status: "not-configured", previewCode: code };
  }

  const sent = await sendPasswordCode(customer.email, customer.name, code);
  if (!sent) {
    await db.delete(customerPasswordOtps).where(eq(customerPasswordOtps.id, id));
    console.error("Password code email was not accepted");
    return { status: "unavailable" };
  }
  return { status: "sent" };
}

export async function verifyPasswordChangeOtp(customerId: string, code: string): Promise<PasswordOtpVerify> {
  const normalized = String(code ?? "").replace(/\s+/g, "");
  if (!/^\d{6}$/.test(normalized)) return { status: "invalid" };

  const db = getDb();
  const now = new Date().toISOString();
  const [row] = await db
    .select({
      id: customerPasswordOtps.id,
      codeHash: customerPasswordOtps.codeHash,
      attempts: customerPasswordOtps.attempts,
      expiresAt: customerPasswordOtps.expiresAt,
    })
    .from(customerPasswordOtps)
    .where(
      and(
        eq(customerPasswordOtps.customerId, customerId),
        isNull(customerPasswordOtps.usedAt),
        isNull(customerPasswordOtps.verifiedAt),
      ),
    )
    .orderBy(desc(customerPasswordOtps.createdAt))
    .limit(1);
  if (!row) return { status: "invalid" };
  if (row.expiresAt <= now) return { status: "expired" };
  if (row.attempts >= MAX_ATTEMPTS) return { status: "too-many" };

  const matches = await verifyPassword(normalized, row.codeHash);
  if (!matches) {
    const nextAttempts = row.attempts + 1;
    await db
      .update(customerPasswordOtps)
      .set({ attempts: nextAttempts, usedAt: nextAttempts >= MAX_ATTEMPTS ? now : null })
      .where(and(eq(customerPasswordOtps.id, row.id), isNull(customerPasswordOtps.usedAt), isNull(customerPasswordOtps.verifiedAt)));
    return { status: nextAttempts >= MAX_ATTEMPTS ? "too-many" : "invalid" };
  }

  const proof = createSessionToken();
  const proofExpires = new Date(Date.now() + PROOF_TTL_MS).toISOString();
  const verified = await db
    .update(customerPasswordOtps)
    .set({
      verifiedAt: now,
      proofHash: await hashSessionToken(proof),
      expiresAt: proofExpires,
      codeHash: "revoked",
    })
    .where(
      and(
        eq(customerPasswordOtps.id, row.id),
        isNull(customerPasswordOtps.usedAt),
        isNull(customerPasswordOtps.verifiedAt),
        sql`${customerPasswordOtps.expiresAt} > ${now}`,
      ),
    );
  if (affectedRows(verified) !== 1) return { status: "invalid" };
  return { status: "verified", proof };
}

export async function changeCustomerPassword(input: {
  customerId: string;
  proof: string;
  password: unknown;
  confirmPassword: unknown;
}) {
  const password = customerPassword(input.password);
  if (password !== String(input.confirmPassword ?? "")) throw new CustomerAuthError("password-mismatch");
  if (!input.proof || input.proof.length > 200) throw new CustomerAuthError("proof-required");

  const db = getDb();
  const now = new Date().toISOString();
  const proofHash = await hashSessionToken(input.proof);
  const [row] = await db
    .select({
      id: customerPasswordOtps.id,
      expiresAt: customerPasswordOtps.expiresAt,
      passwordHash: customers.passwordHash,
      emailVerifiedAt: customers.emailVerifiedAt,
    })
    .from(customerPasswordOtps)
    .innerJoin(customers, eq(customers.id, customerPasswordOtps.customerId))
    .where(
      and(
        eq(customerPasswordOtps.customerId, input.customerId),
        eq(customerPasswordOtps.proofHash, proofHash),
        isNull(customerPasswordOtps.usedAt),
      ),
    )
    .limit(1);
  if (!row || row.expiresAt <= now) throw new CustomerAuthError("proof-required");
  if (await verifyPassword(password, row.passwordHash)) throw new CustomerAuthError("password-same");

  const passwordHash = await hashPassword(password);
  const sessionToken = (await cookies()).get(CUSTOMER_SESSION_COOKIE)?.value ?? "";
  const sessionHash = sessionToken ? await hashSessionToken(sessionToken) : "";

  await db.transaction(async (tx) => {
    const consumed = await tx
      .update(customerPasswordOtps)
      .set({ usedAt: now })
      .where(and(eq(customerPasswordOtps.id, row.id), isNull(customerPasswordOtps.usedAt), sql`${customerPasswordOtps.expiresAt} > ${now}`));
    if (affectedRows(consumed) !== 1) throw new CustomerAuthError("proof-required");
    await tx
      .update(customers)
      .set({
        passwordHash,
        emailVerifiedAt: row.emailVerifiedAt ?? now,
        updatedAt: now,
      })
      .where(eq(customers.id, input.customerId));
    if (sessionHash) {
      await tx
        .delete(customerSessions)
        .where(and(eq(customerSessions.customerId, input.customerId), ne(customerSessions.tokenHash, sessionHash)));
    }
  });
}

async function customerIdForEmail(emailInput: unknown) {
  let email: string;
  try {
    email = customerEmail(emailInput);
  } catch {
    return { status: "invalid-email" as const };
  }
  const [customer] = await getDb()
    .select({ id: customers.id, active: customers.active })
    .from(customers)
    .where(eq(customers.email, email))
    .limit(1);
  if (!customer?.active) return { status: "unknown" as const };
  return { status: "found" as const, id: customer.id };
}

export async function requestForgotCustomerPasswordOtp(emailInput: unknown) {
  const customer = await customerIdForEmail(emailInput);
  if (customer.status !== "found") return customer;
  return requestPasswordChangeOtp(customer.id);
}

export async function verifyForgotCustomerPasswordOtp(emailInput: unknown, code: string): Promise<PasswordOtpVerify> {
  const customer = await customerIdForEmail(emailInput);
  if (customer.status !== "found") return { status: "invalid" };
  return verifyPasswordChangeOtp(customer.id, code);
}

export async function resetCustomerPasswordFromProof(input: {
  proof: string;
  password: unknown;
  confirmPassword: unknown;
}) {
  const password = customerPassword(input.password);
  if (password !== String(input.confirmPassword ?? "")) throw new CustomerAuthError("password-mismatch");
  if (!input.proof || input.proof.length > 200) throw new CustomerAuthError("proof-required");

  const db = getDb();
  const now = new Date().toISOString();
  const proofHash = await hashSessionToken(input.proof);
  const [row] = await db
    .select({
      id: customerPasswordOtps.id,
      customerId: customerPasswordOtps.customerId,
      expiresAt: customerPasswordOtps.expiresAt,
      passwordHash: customers.passwordHash,
      email: customers.email,
      emailVerifiedAt: customers.emailVerifiedAt,
    })
    .from(customerPasswordOtps)
    .innerJoin(customers, eq(customers.id, customerPasswordOtps.customerId))
    .where(and(eq(customerPasswordOtps.proofHash, proofHash), isNull(customerPasswordOtps.usedAt)))
    .limit(1);
  if (!row || row.expiresAt <= now) throw new CustomerAuthError("proof-required");
  if (await verifyPassword(password, row.passwordHash)) throw new CustomerAuthError("password-same");

  const passwordHash = await hashPassword(password);
  await db.transaction(async (tx) => {
    const consumed = await tx
      .update(customerPasswordOtps)
      .set({ usedAt: now })
      .where(and(eq(customerPasswordOtps.id, row.id), isNull(customerPasswordOtps.usedAt), sql`${customerPasswordOtps.expiresAt} > ${now}`));
    if (affectedRows(consumed) !== 1) throw new CustomerAuthError("proof-required");
    await tx
      .update(customers)
      .set({ passwordHash, emailVerifiedAt: row.emailVerifiedAt ?? now, updatedAt: now })
      .where(eq(customers.id, row.customerId));
    await tx.delete(customerSessions).where(eq(customerSessions.customerId, row.customerId));
  });
  return { email: row.email };
}
