import { and, eq, isNull, sql } from "drizzle-orm";
import { getDb } from "@/db";
import { affectedRows } from "@/db/result";
import { customerEmailVerifications, customers } from "@/db/schema";
import { sendTextEmail } from "@/lib/server/mail";
import { emailDeliveryConfig } from "@/lib/server/payments/config";
import { createSessionToken, hashSessionToken } from "@/lib/server/session";

const VERIFICATION_TTL_MS = 1000 * 60 * 60 * 24;

export type VerificationRequest =
  | { status: "sent" }
  | { status: "already-verified" }
  | { status: "not-configured"; previewUrl?: string }
  | { status: "unavailable" };

export async function requestEmailVerification(customerId: string, origin: string, magic = false, resetPassword = false): Promise<VerificationRequest> {
  const db = getDb();
  const [customer] = await db
    .select({ id: customers.id, email: customers.email, name: customers.name, emailVerifiedAt: customers.emailVerifiedAt, active: customers.active })
    .from(customers)
    .where(eq(customers.id, customerId))
    .limit(1);
  if (!customer?.active) return { status: "unavailable" };
  if (customer.emailVerifiedAt && !magic) return { status: "already-verified" };

  const token = createSessionToken();
  const expiresAt = new Date(Date.now() + VERIFICATION_TTL_MS).toISOString();
  await db.delete(customerEmailVerifications).where(and(eq(customerEmailVerifications.customerId, customer.id), isNull(customerEmailVerifications.usedAt)));
  await db.insert(customerEmailVerifications).values({
    id: crypto.randomUUID(),
    customerId: customer.id,
    tokenHash: await hashSessionToken(token),
    expiresAt,
  });

  const verifyUrl = new URL(magic ? "/api/customer/verify-email" : "/verify-email", origin);
  verifyUrl.searchParams.set("token", token);
  if (magic && resetPassword) verifyUrl.searchParams.set("reset", "1");
  const delivery = emailDeliveryConfig();
  if (!delivery) {
    if (process.env.NODE_ENV === "production") return { status: "not-configured" };
    return { status: "not-configured", previewUrl: verifyUrl.toString() };
  }

  const sent = await sendTextEmail(
    customer.email,
    "Verify your TouchTel fix your phone email address",
    `Hello ${customer.name},\n\nPlease confirm your email address to finish setting up your TouchTel account.\n\nVerify my email: ${verifyUrl.toString()}\n\nThis link expires in 24 hours and can be used once. If you did not request this, you can safely ignore this email.`,
  );
  if (sent !== "sent") {
    console.error("Verification email was not accepted");
    return { status: "unavailable" };
  }
  return { status: "sent" };
}

export async function consumeEmailVerification(token: string) {
  if (!token || token.length > 200 || token.startsWith("acct.")) return "invalid" as const;
  const db = getDb();
  const tokenHash = await hashSessionToken(token);
  const [row] = await db
    .select({
      id: customerEmailVerifications.id,
      customerId: customerEmailVerifications.customerId,
      expiresAt: customerEmailVerifications.expiresAt,
      usedAt: customerEmailVerifications.usedAt,
    })
    .from(customerEmailVerifications)
    .where(eq(customerEmailVerifications.tokenHash, tokenHash))
    .limit(1);
  if (!row) return "invalid" as const;
  if (row.usedAt) return "used" as const;
  if (row.expiresAt <= new Date().toISOString()) return "expired" as const;

  const now = new Date().toISOString();
  return db.transaction(async (tx) => {
    const consumed = await tx
      .update(customerEmailVerifications)
      .set({ usedAt: now })
      .where(
        and(
          eq(customerEmailVerifications.id, row.id),
          isNull(customerEmailVerifications.usedAt),
          sql`${customerEmailVerifications.expiresAt} > ${now}`,
        ),
      );
    if (affectedRows(consumed) !== 1) return "used" as const;
    await tx.update(customers).set({ emailVerifiedAt: now, updatedAt: now }).where(eq(customers.id, row.customerId));
    return "verified" as const;
  });
}

export async function markGoogleEmailVerified(customerId: string) {
  const now = new Date().toISOString();
  await getDb()
    .update(customers)
    .set({ emailVerifiedAt: now, updatedAt: now })
    .where(and(eq(customers.id, customerId), isNull(customers.emailVerifiedAt)));
}
