import { and, desc, eq, isNull, ne, sql } from "drizzle-orm";
import { getDb } from "@/db";
import { affectedRows } from "@/db/result";
import { adminPasswordOtps, adminSecurityEvents, adminSessions, admins } from "@/db/schema";
import { ADMIN_MIN_PASSWORD_LENGTH, AdminAccountError } from "@/lib/server/admin/account";
import { sendAdminEmail } from "@/lib/server/admin/mail";
import { hashPassword, verifyPassword } from "@/lib/server/password";
import { emailDeliveryConfig } from "@/lib/server/payments/config";
import { createSessionToken, hashSessionToken, sessionCookieBase } from "@/lib/server/session";

const OTP_TTL_MS = 10 * 60 * 1000;
const PROOF_TTL_MS = 10 * 60 * 1000;
const RESEND_COOLDOWN_MS = 60 * 1000;
const MAX_ATTEMPTS = 5;

export const ADMIN_PASSWORD_PROOF_COOKIE = "admin_password_proof";

const MESSAGES: Record<string, string> = {
  "password-rules": `Use at least ${ADMIN_MIN_PASSWORD_LENGTH} characters.`,
  "password-mismatch": "The new passwords do not match.",
  "password-same": "Choose a different password.",
  "invalid-code": "That code is not correct. Try again.",
  expired: "That code has expired. Request a new one.",
  "too-many": "Too many incorrect codes. Request a new one.",
  cooldown: "A code was just sent. Wait a moment before requesting another.",
  "proof-required": "Verify the email code before changing your password.",
  "not-configured": "The code could not be sent because email delivery is not configured.",
  "unknown-email": "No administrator account was found with this email.",
  "invalid-email": "Enter a valid email address.",
  limited: "Too many attempts. Please wait and try again.",
  unavailable: "That change could not be saved. Try again.",
};

export function adminPasswordMessage(code: string) {
  return MESSAGES[code] ?? MESSAGES.unavailable;
}

export function adminPasswordProofCookieOptions(maxAge = PROOF_TTL_MS / 1000) {
  return { ...sessionCookieBase(), maxAge, path: "/" };
}

export type AdminPasswordOtpRequest =
  | { status: "sent" }
  | { status: "cooldown" }
  | { status: "not-configured"; previewCode?: string }
  | { status: "unavailable" };

export type AdminPasswordOtpVerify =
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

function nextPassword(value: unknown) {
  const password = String(value ?? "");
  if (password.length < ADMIN_MIN_PASSWORD_LENGTH || password.length > 200) throw new AdminAccountError("password-rules");
  return password;
}

export async function requestAdminPasswordOtp(adminId: string): Promise<AdminPasswordOtpRequest> {
  const db = getDb();
  const [admin] = await db
    .select({ id: admins.id, email: admins.email, name: admins.name, active: admins.active })
    .from(admins)
    .where(eq(admins.id, adminId))
    .limit(1);
  if (!admin?.active) return { status: "unavailable" };

  const [pending] = await db
    .select({ id: adminPasswordOtps.id, createdAt: adminPasswordOtps.createdAt })
    .from(adminPasswordOtps)
    .where(and(eq(adminPasswordOtps.adminId, admin.id), isNull(adminPasswordOtps.usedAt), isNull(adminPasswordOtps.verifiedAt)))
    .orderBy(desc(adminPasswordOtps.createdAt))
    .limit(1);
  if (pending && Date.parse(pending.createdAt) > Date.now() - RESEND_COOLDOWN_MS) return { status: "cooldown" };

  const code = createOtpCode();
  const id = crypto.randomUUID();
  const expiresAt = new Date(Date.now() + OTP_TTL_MS).toISOString();
  await db.delete(adminPasswordOtps).where(and(eq(adminPasswordOtps.adminId, admin.id), isNull(adminPasswordOtps.usedAt)));
  await db.insert(adminPasswordOtps).values({
    id,
    adminId: admin.id,
    codeHash: await hashPassword(code),
    attempts: 0,
    expiresAt,
  });

  const delivery = emailDeliveryConfig();
  if (!delivery) {
    if (process.env.NODE_ENV === "production") {
      await db.delete(adminPasswordOtps).where(eq(adminPasswordOtps.id, id));
      return { status: "not-configured" };
    }
    return { status: "not-configured", previewCode: code };
  }

  const sent = await sendAdminEmail(
    admin.email,
    "Your TouchTel admin password change code",
    `Hello ${admin.name},\n\nYour administrator password change code is: ${code}\n\nThis code expires in 10 minutes. TouchTel will never ask you to share this code with anyone.\n\nIf you did not request this, please ignore this email and review your account security.`,
  );
  if (sent !== "sent") {
    await db.delete(adminPasswordOtps).where(eq(adminPasswordOtps.id, id));
    return { status: "unavailable" };
  }
  return { status: "sent" };
}

export async function verifyAdminPasswordOtp(adminId: string, code: string): Promise<AdminPasswordOtpVerify> {
  const normalized = String(code ?? "").replace(/\s+/g, "");
  if (!/^\d{6}$/.test(normalized)) return { status: "invalid" };

  const db = getDb();
  const now = new Date().toISOString();
  const [row] = await db
    .select({
      id: adminPasswordOtps.id,
      codeHash: adminPasswordOtps.codeHash,
      attempts: adminPasswordOtps.attempts,
      expiresAt: adminPasswordOtps.expiresAt,
    })
    .from(adminPasswordOtps)
    .where(and(eq(adminPasswordOtps.adminId, adminId), isNull(adminPasswordOtps.usedAt), isNull(adminPasswordOtps.verifiedAt)))
    .orderBy(desc(adminPasswordOtps.createdAt))
    .limit(1);
  if (!row) return { status: "invalid" };
  if (row.expiresAt <= now) return { status: "expired" };
  if (row.attempts >= MAX_ATTEMPTS) return { status: "too-many" };

  const matches = await verifyPassword(normalized, row.codeHash);
  if (!matches) {
    const nextAttempts = row.attempts + 1;
    await db
      .update(adminPasswordOtps)
      .set({ attempts: nextAttempts, usedAt: nextAttempts >= MAX_ATTEMPTS ? now : null })
      .where(and(eq(adminPasswordOtps.id, row.id), isNull(adminPasswordOtps.usedAt), isNull(adminPasswordOtps.verifiedAt)));
    return { status: nextAttempts >= MAX_ATTEMPTS ? "too-many" : "invalid" };
  }

  const proof = createSessionToken();
  const proofExpires = new Date(Date.now() + PROOF_TTL_MS).toISOString();
  const verified = await db
    .update(adminPasswordOtps)
    .set({
      verifiedAt: now,
      proofHash: await hashSessionToken(proof),
      expiresAt: proofExpires,
      codeHash: "revoked",
    })
    .where(
      and(
        eq(adminPasswordOtps.id, row.id),
        isNull(adminPasswordOtps.usedAt),
        isNull(adminPasswordOtps.verifiedAt),
        sql`${adminPasswordOtps.expiresAt} > ${now}`,
      ),
    );
  if (affectedRows(verified) !== 1) return { status: "invalid" };
  return { status: "verified", proof };
}

export async function changeAdminPasswordWithOtp(input: {
  adminId: string;
  sessionId: string;
  proof: string;
  password: unknown;
  confirmPassword: unknown;
}) {
  const password = nextPassword(input.password);
  if (password !== String(input.confirmPassword ?? "")) throw new AdminAccountError("password-mismatch");
  if (!input.sessionId || !input.proof || input.proof.length > 200) throw new AdminAccountError("proof-required");

  const db = getDb();
  const now = new Date().toISOString();
  const proofHash = await hashSessionToken(input.proof);
  const [row] = await db
    .select({
      id: adminPasswordOtps.id,
      expiresAt: adminPasswordOtps.expiresAt,
      passwordHash: admins.passwordHash,
    })
    .from(adminPasswordOtps)
    .innerJoin(admins, eq(admins.id, adminPasswordOtps.adminId))
    .where(and(eq(adminPasswordOtps.adminId, input.adminId), eq(adminPasswordOtps.proofHash, proofHash), isNull(adminPasswordOtps.usedAt)))
    .limit(1);
  if (!row || row.expiresAt <= now) throw new AdminAccountError("proof-required");
  if (await verifyPassword(password, row.passwordHash)) throw new AdminAccountError("password-same");

  const passwordHash = await hashPassword(password);
  await db.transaction(async (tx) => {
    const consumed = await tx
      .update(adminPasswordOtps)
      .set({ usedAt: now })
      .where(and(eq(adminPasswordOtps.id, row.id), isNull(adminPasswordOtps.usedAt), sql`${adminPasswordOtps.expiresAt} > ${now}`));
    if (affectedRows(consumed) !== 1) throw new AdminAccountError("proof-required");
    await tx.update(admins).set({ passwordHash, updatedAt: now }).where(eq(admins.id, input.adminId));
    await tx.delete(adminSessions).where(and(eq(adminSessions.adminId, input.adminId), ne(adminSessions.id, input.sessionId)));
    await tx.insert(adminSecurityEvents).values({
      id: crypto.randomUUID(),
      adminId: input.adminId,
      event: "password_changed",
      createdAt: now,
    });
  });
}

const ADMIN_EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

async function adminIdForEmail(emailInput: unknown) {
  const email = String(emailInput ?? "").trim().toLowerCase().slice(0, 180);
  if (!ADMIN_EMAIL_PATTERN.test(email)) return { status: "invalid-email" as const };
  const [admin] = await getDb()
    .select({ id: admins.id, active: admins.active })
    .from(admins)
    .where(eq(admins.email, email))
    .limit(1);
  if (!admin?.active) return { status: "unknown" as const };
  return { status: "found" as const, id: admin.id };
}

export async function requestForgotAdminPasswordOtp(emailInput: unknown) {
  const admin = await adminIdForEmail(emailInput);
  if (admin.status !== "found") return admin;
  return requestAdminPasswordOtp(admin.id);
}

export async function verifyForgotAdminPasswordOtp(emailInput: unknown, code: string): Promise<AdminPasswordOtpVerify> {
  const admin = await adminIdForEmail(emailInput);
  if (admin.status !== "found") return { status: "invalid" };
  return verifyAdminPasswordOtp(admin.id, code);
}

export async function resetAdminPasswordFromProof(input: {
  proof: string;
  password: unknown;
  confirmPassword: unknown;
}) {
  const password = nextPassword(input.password);
  if (password !== String(input.confirmPassword ?? "")) throw new AdminAccountError("password-mismatch");
  if (!input.proof || input.proof.length > 200) throw new AdminAccountError("proof-required");

  const db = getDb();
  const now = new Date().toISOString();
  const proofHash = await hashSessionToken(input.proof);
  const [row] = await db
    .select({
      id: adminPasswordOtps.id,
      adminId: adminPasswordOtps.adminId,
      expiresAt: adminPasswordOtps.expiresAt,
      passwordHash: admins.passwordHash,
      email: admins.email,
    })
    .from(adminPasswordOtps)
    .innerJoin(admins, eq(admins.id, adminPasswordOtps.adminId))
    .where(and(eq(adminPasswordOtps.proofHash, proofHash), isNull(adminPasswordOtps.usedAt)))
    .limit(1);
  if (!row || row.expiresAt <= now) throw new AdminAccountError("proof-required");
  if (await verifyPassword(password, row.passwordHash)) throw new AdminAccountError("password-same");

  const passwordHash = await hashPassword(password);
  await db.transaction(async (tx) => {
    const consumed = await tx
      .update(adminPasswordOtps)
      .set({ usedAt: now })
      .where(and(eq(adminPasswordOtps.id, row.id), isNull(adminPasswordOtps.usedAt), sql`${adminPasswordOtps.expiresAt} > ${now}`));
    if (affectedRows(consumed) !== 1) throw new AdminAccountError("proof-required");
    await tx.update(admins).set({ passwordHash, updatedAt: now }).where(eq(admins.id, row.adminId));
    await tx.delete(adminSessions).where(eq(adminSessions.adminId, row.adminId));
    await tx.insert(adminSecurityEvents).values({
      id: crypto.randomUUID(),
      adminId: row.adminId,
      event: "password_reset",
      createdAt: now,
    });
  });
  return { email: row.email };
}
