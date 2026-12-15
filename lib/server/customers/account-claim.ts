import { and, eq, isNull, sql } from "drizzle-orm";
import { getDb } from "@/db";
import { affectedRows } from "@/db/result";
import { customerPasswordOtps, customers } from "@/db/schema";
import { createCustomerSession } from "@/lib/server/customer-auth";
import { hashPassword, verifyPassword } from "@/lib/server/password";
import { sendTextEmail } from "@/lib/server/mail";
import { emailDeliveryConfig } from "@/lib/server/payments/config";
import { createSessionToken, hashSessionToken, sessionCookieBase } from "@/lib/server/session";

const OTP_TTL_MS = 10 * 60 * 1000;
const PROOF_TTL_MS = 10 * 60 * 1000;
const RESEND_COOLDOWN_MS = 60 * 1000;
const MAX_ATTEMPTS = 5;
const PENDING_CODE = "pending";

export const ACCOUNT_CLAIM_COOKIE = "customer_account_claim";
export const ACCOUNT_CLAIM_PREVIEW_COOKIE = "customer_claim_preview";

export function accountClaimCookieOptions(maxAge = OTP_TTL_MS / 1000) {
  return { ...sessionCookieBase(), maxAge, path: "/" };
}

export type AccountClaimKind = "created" | "existing";

export function accountClaimCookieValue(kind: AccountClaimKind, claimId: string) {
  return `${kind}:${claimId}`;
}

export function readAccountClaimCookie(value: string | undefined) {
  const match = /^(created|existing):([0-9a-f-]{36})$/i.exec(value ?? "");
  if (!match) return null;
  return { kind: match[1].toLowerCase() as AccountClaimKind, claimId: match[2] };
}

type ClaimStart = {
  status: AccountClaimKind;
  claimId: string;
  previewCode?: string;
};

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

async function sendClaimCode(email: string, name: string, code: string) {
  const sent = await sendTextEmail(
    email,
    "Your TouchTel account code",
    `Hello ${name},\n\nYour account code is: ${code}\n\nEnter it on the confirmation page to choose your password. This code expires in 10 minutes.\n\nIf you did not place this order or repair request, you can ignore this email.`,
  );
  return sent === "sent";
}

async function customerForClaim(claimId: string) {
  const [row] = await getDb()
    .select({
      id: customerPasswordOtps.id,
      customerId: customerPasswordOtps.customerId,
      codeHash: customerPasswordOtps.codeHash,
      attempts: customerPasswordOtps.attempts,
      expiresAt: customerPasswordOtps.expiresAt,
      verifiedAt: customerPasswordOtps.verifiedAt,
      usedAt: customerPasswordOtps.usedAt,
      email: customers.email,
      name: customers.name,
      active: customers.active,
    })
    .from(customerPasswordOtps)
    .innerJoin(customers, eq(customers.id, customerPasswordOtps.customerId))
    .where(eq(customerPasswordOtps.id, claimId))
    .limit(1);
  return row ?? null;
}

export async function startAccountClaim(customer: { id: string; email: string; name: string }, existing: boolean): Promise<ClaimStart | { status: "unavailable" }> {
  const db = getDb();
  const claimId = crypto.randomUUID();
  const expiresAt = new Date(Date.now() + OTP_TTL_MS).toISOString();
  await db.delete(customerPasswordOtps).where(and(eq(customerPasswordOtps.customerId, customer.id), isNull(customerPasswordOtps.usedAt), isNull(customerPasswordOtps.verifiedAt)));
  await db.insert(customerPasswordOtps).values({
    id: claimId,
    customerId: customer.id,
    codeHash: PENDING_CODE,
    attempts: 0,
    expiresAt,
  });
  if (existing) return { status: "existing", claimId };
  const issued = await issueAccountClaimCode(claimId);
  if (issued.status === "expired") return { status: "unavailable" };
  return { status: "created", claimId, previewCode: issued.previewCode };
}

export async function issueAccountClaimCode(claimId: string): Promise<{ status: "sent" | "cooldown" | "not-configured" | "unavailable" | "expired"; previewCode?: string }> {
  const row = await customerForClaim(claimId);
  if (!row?.active || row.verifiedAt || row.usedAt) return { status: "expired" };
  const now = Date.now();
  const issuedAt = Date.parse(row.expiresAt) - OTP_TTL_MS;
  if (row.codeHash !== PENDING_CODE && issuedAt > now - RESEND_COOLDOWN_MS) return { status: "cooldown" };

  const code = createOtpCode();
  const expiresAt = new Date(now + OTP_TTL_MS).toISOString();
  await getDb()
    .update(customerPasswordOtps)
    .set({ codeHash: await hashPassword(code), attempts: 0, expiresAt, verifiedAt: null, usedAt: null, proofHash: null })
    .where(and(eq(customerPasswordOtps.id, row.id), isNull(customerPasswordOtps.usedAt), isNull(customerPasswordOtps.verifiedAt)));

  const delivery = emailDeliveryConfig();
  if (!delivery) {
    if (process.env.NODE_ENV === "production") {
      await getDb().update(customerPasswordOtps).set({ codeHash: PENDING_CODE }).where(eq(customerPasswordOtps.id, row.id));
      return { status: "not-configured" };
    }
    return { status: "not-configured", previewCode: code };
  }
  const sent = await sendClaimCode(row.email, row.name, code);
  if (!sent) {
    await getDb().update(customerPasswordOtps).set({ codeHash: PENDING_CODE }).where(eq(customerPasswordOtps.id, row.id));
    console.error("Account code email was not accepted");
    return { status: "unavailable" };
  }
  return { status: "sent" };
}

export async function verifyAccountClaim(cookieValue: string, code: string): Promise<
  | { status: "verified"; proof: string; sessionToken: string }
  | { status: "invalid" | "expired" | "too-many" | "unavailable" }
> {
  const claim = readAccountClaimCookie(cookieValue);
  const normalized = String(code ?? "").replace(/\s+/g, "");
  if (!claim || !/^\d{6}$/.test(normalized)) return { status: "invalid" };
  const row = await customerForClaim(claim.claimId);
  if (!row?.active || row.usedAt || row.verifiedAt) return { status: "invalid" };
  const now = new Date().toISOString();
  if (row.codeHash === PENDING_CODE) return { status: "invalid" };
  if (row.expiresAt <= now) return { status: "expired" };
  if (row.attempts >= MAX_ATTEMPTS) return { status: "too-many" };

  const matches = await verifyPassword(normalized, row.codeHash);
  if (!matches) {
    const nextAttempts = row.attempts + 1;
    await getDb()
      .update(customerPasswordOtps)
      .set({ attempts: nextAttempts, usedAt: nextAttempts >= MAX_ATTEMPTS ? now : null })
      .where(and(eq(customerPasswordOtps.id, row.id), isNull(customerPasswordOtps.usedAt), isNull(customerPasswordOtps.verifiedAt)));
    return { status: nextAttempts >= MAX_ATTEMPTS ? "too-many" : "invalid" };
  }

  const proof = createSessionToken();
  const proofExpires = new Date(Date.now() + PROOF_TTL_MS).toISOString();
  const verified = await getDb()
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
  await getDb()
    .update(customers)
    .set({ emailVerifiedAt: now, updatedAt: now })
    .where(and(eq(customers.id, row.customerId), isNull(customers.emailVerifiedAt)));
  const sessionToken = await createCustomerSession(row.customerId);
  return { status: "verified", proof, sessionToken };
}
