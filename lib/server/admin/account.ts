import { and, desc, eq, isNull, ne, sql } from "drizzle-orm";
import { getDb, type DatabaseTransaction } from "@/db";
import { affectedRows } from "@/db/result";
import {
  type AdminRole,
  adminEmailChangeTokens,
  adminPasswordResetTokens,
  adminSecurityEvents,
  adminSessions,
  admins,
} from "@/db/schema";
import { sendAdminEmail } from "@/lib/server/admin/mail";
import { allowAdminAttempt } from "@/lib/server/admin/rate-limit";
import type { AdminSessionUser } from "@/lib/server/admin-auth";
import { hashPassword, verifyPassword } from "@/lib/server/password";
import { createSessionToken, hashSessionToken } from "@/lib/server/session";

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const RESET_TTL_MS = 45 * 60 * 1000;
const EMAIL_TTL_MS = 60 * 60 * 1000;

export const ADMIN_MIN_PASSWORD_LENGTH = 10;

export class AdminAccountError extends Error {
  constructor(readonly code: string) {
    super(code);
  }
}

function cleanName(value: unknown) {
  return String(value ?? "").replace(/\s+/g, " ").trim().slice(0, 80);
}

function cleanEmail(value: unknown) {
  return String(value ?? "").trim().toLowerCase().slice(0, 180);
}

function passwordProblem(password: string) {
  if (password.length < ADMIN_MIN_PASSWORD_LENGTH || password.length > 200) return "password-rules";
  return null;
}

export function adminRecoveryEmail() {
  const email = process.env.ADMIN_RECOVERY_EMAIL?.trim().toLowerCase() ?? "";
  return EMAIL_PATTERN.test(email) ? email : null;
}

async function recordEvent(adminId: string, event: string) {
  await getDb().insert(adminSecurityEvents).values({
    id: crypto.randomUUID(),
    adminId,
    event,
    createdAt: new Date().toISOString(),
  });
}

async function consumeResetToken(tx: DatabaseTransaction, id: string, now: string) {
  const result = await tx
    .update(adminPasswordResetTokens)
    .set({ usedAt: now })
    .where(and(eq(adminPasswordResetTokens.id, id), isNull(adminPasswordResetTokens.usedAt), sql`${adminPasswordResetTokens.expiresAt} > ${now}`));
  return affectedRows(result) === 1;
}

async function consumeEmailToken(tx: DatabaseTransaction, id: string, now: string) {
  const result = await tx
    .update(adminEmailChangeTokens)
    .set({ usedAt: now })
    .where(and(eq(adminEmailChangeTokens.id, id), isNull(adminEmailChangeTokens.usedAt), sql`${adminEmailChangeTokens.expiresAt} > ${now}`));
  return affectedRows(result) === 1;
}

export async function listAdminSessions(adminId: string) {
  return getDb()
    .select({
      id: adminSessions.id,
      createdAt: adminSessions.createdAt,
      expiresAt: adminSessions.expiresAt,
    })
    .from(adminSessions)
    .where(eq(adminSessions.adminId, adminId))
    .orderBy(desc(adminSessions.createdAt));
}

export async function listAdminSecurityEvents(adminId: string) {
  return getDb()
    .select({ event: adminSecurityEvents.event, createdAt: adminSecurityEvents.createdAt })
    .from(adminSecurityEvents)
    .where(eq(adminSecurityEvents.adminId, adminId))
    .orderBy(desc(adminSecurityEvents.createdAt))
    .limit(8);
}

export async function updateAdminName(admin: AdminSessionUser, name: unknown) {
  const cleaned = cleanName(name);
  if (cleaned.length < 2) throw new AdminAccountError("name");
  const now = new Date().toISOString();
  await getDb().update(admins).set({ name: cleaned, updatedAt: now }).where(eq(admins.id, admin.id));
  await recordEvent(admin.id, "name_updated");
}

export async function changeAdminPassword(admin: AdminSessionUser, currentPassword: string, nextPassword: string, confirmPassword: string) {
  if (!admin.sessionId) throw new AdminAccountError("unavailable");
  const [row] = await getDb().select({ passwordHash: admins.passwordHash }).from(admins).where(eq(admins.id, admin.id)).limit(1);
  if (!row || !(await verifyPassword(currentPassword, row.passwordHash))) throw new AdminAccountError("password-current");
  if (passwordProblem(nextPassword)) throw new AdminAccountError("password-rules");
  if (nextPassword !== confirmPassword) throw new AdminAccountError("password-mismatch");
  if (await verifyPassword(nextPassword, row.passwordHash)) throw new AdminAccountError("password-same");
  const now = new Date().toISOString();
  await getDb().update(admins).set({ passwordHash: await hashPassword(nextPassword), updatedAt: now }).where(eq(admins.id, admin.id));
  await getDb().delete(adminSessions).where(and(eq(adminSessions.adminId, admin.id), ne(adminSessions.id, admin.sessionId)));
  await recordEvent(admin.id, "password_changed");
}

export async function requestAdminPasswordReset(email: string, origin: string) {
  const normalized = cleanEmail(email);
  const allowed = await allowAdminAttempt("forgot-password", normalized || "blank");
  if (!allowed || !EMAIL_PATTERN.test(normalized)) return null;
  const [admin] = await getDb()
    .select({ id: admins.id, name: admins.name, active: admins.active })
    .from(admins)
    .where(eq(admins.email, normalized))
    .limit(1);
  if (!admin?.active) return null;
  const token = createSessionToken();
  const now = new Date();
  await getDb()
    .delete(adminPasswordResetTokens)
    .where(and(eq(adminPasswordResetTokens.adminId, admin.id), isNull(adminPasswordResetTokens.usedAt)));
  await getDb().insert(adminPasswordResetTokens).values({
    id: crypto.randomUUID(),
    adminId: admin.id,
    tokenHash: await hashSessionToken(token),
    expiresAt: new Date(now.getTime() + RESET_TTL_MS).toISOString(),
    createdAt: now.toISOString(),
  });
  const path = `/admin/reset-password?token=${encodeURIComponent(token)}`;
  const sent = await sendAdminEmail(
    normalized,
    "Reset your TouchTel admin password",
    `Hello ${admin.name},\n\nWe received a request to reset your administrator password. Use the link below to choose a new one.\n\nReset my password: ${new URL(path, origin).toString()}\n\nThis link expires in 45 minutes and can be used once. If you did not request a reset, you can ignore this email.`,
  );
  if (sent === "not-configured" && process.env.NODE_ENV !== "production") return path;
  return null;
}

export async function resetAdminPassword(token: string, nextPassword: string, confirmPassword: string) {
  if (!token || token.length > 200) throw new AdminAccountError("token-invalid");
  if (!(await allowAdminAttempt("reset", token))) throw new AdminAccountError("limited");
  if (passwordProblem(nextPassword)) throw new AdminAccountError("password-rules");
  if (nextPassword !== confirmPassword) throw new AdminAccountError("password-mismatch");
  const tokenHash = await hashSessionToken(token);
  const [row] = await getDb()
    .select({
      id: adminPasswordResetTokens.id,
      adminId: adminPasswordResetTokens.adminId,
      expiresAt: adminPasswordResetTokens.expiresAt,
      usedAt: adminPasswordResetTokens.usedAt,
    })
    .from(adminPasswordResetTokens)
    .where(eq(adminPasswordResetTokens.tokenHash, tokenHash))
    .limit(1);
  if (!row) throw new AdminAccountError("token-invalid");
  if (row.usedAt) throw new AdminAccountError("token-used");
  const now = new Date().toISOString();
  if (row.expiresAt <= now) throw new AdminAccountError("token-expired");
  const passwordHash = await hashPassword(nextPassword);
  const consumed = await getDb().transaction(async (tx) => {
    if (!(await consumeResetToken(tx, row.id, now))) return false;
    await tx.update(admins).set({ passwordHash, updatedAt: now }).where(eq(admins.id, row.adminId));
    await tx.delete(adminSessions).where(eq(adminSessions.adminId, row.adminId));
    return true;
  });
  if (!consumed) throw new AdminAccountError("token-used");
  await recordEvent(row.adminId, "password_reset");
}

export async function requestAdminEmailChange(admin: AdminSessionUser, currentPassword: string, email: unknown, origin: string) {
  const [row] = await getDb().select({ passwordHash: admins.passwordHash, email: admins.email }).from(admins).where(eq(admins.id, admin.id)).limit(1);
  if (!row || !(await verifyPassword(currentPassword, row.passwordHash))) throw new AdminAccountError("password-current");
  const nextEmail = cleanEmail(email);
  if (!EMAIL_PATTERN.test(nextEmail)) throw new AdminAccountError("email-invalid");
  if (nextEmail === row.email) throw new AdminAccountError("email-same");
  const [taken] = await getDb().select({ id: admins.id }).from(admins).where(eq(admins.email, nextEmail)).limit(1);
  if (taken) throw new AdminAccountError("email-taken");
  const token = createSessionToken();
  const now = new Date();
  await getDb().delete(adminEmailChangeTokens).where(and(eq(adminEmailChangeTokens.adminId, admin.id), isNull(adminEmailChangeTokens.usedAt)));
  await getDb().insert(adminEmailChangeTokens).values({
    id: crypto.randomUUID(),
    adminId: admin.id,
    newEmail: nextEmail,
    tokenHash: await hashSessionToken(token),
    expiresAt: new Date(now.getTime() + EMAIL_TTL_MS).toISOString(),
    createdAt: now.toISOString(),
  });
  await recordEvent(admin.id, "email_change_requested");
  const path = `/admin/confirm-email?token=${encodeURIComponent(token)}`;
  const sent = await sendAdminEmail(
    nextEmail,
    "Confirm your new TouchTel admin email",
    `Hello ${admin.name},\n\nA new login email was added to a TouchTel administrator account. To confirm it, sign in and open the link below.\n\nConfirm this email: ${new URL(path, origin).toString()}\n\nThis link expires in 60 minutes and can be used once. If you were not expecting this, you can ignore this email.`,
  );
  if (sent === "sent") return null;
  if (sent === "not-configured" && process.env.NODE_ENV !== "production") return path;
  throw new AdminAccountError("email-unavailable");
}

export async function confirmAdminEmailChange(admin: AdminSessionUser, token: string) {
  if (!admin.sessionId) throw new AdminAccountError("unavailable");
  const sessionId = admin.sessionId;
  if (!token || token.length > 200) throw new AdminAccountError("token-invalid");
  if (!(await allowAdminAttempt("email-confirm", token))) throw new AdminAccountError("limited");
  const [row] = await getDb()
    .select({
      id: adminEmailChangeTokens.id,
      adminId: adminEmailChangeTokens.adminId,
      newEmail: adminEmailChangeTokens.newEmail,
      expiresAt: adminEmailChangeTokens.expiresAt,
      usedAt: adminEmailChangeTokens.usedAt,
    })
    .from(adminEmailChangeTokens)
    .where(eq(adminEmailChangeTokens.tokenHash, await hashSessionToken(token)))
    .limit(1);
  if (!row || row.adminId !== admin.id) throw new AdminAccountError("token-invalid");
  if (row.usedAt) throw new AdminAccountError("token-used");
  const now = new Date().toISOString();
  if (row.expiresAt <= now) throw new AdminAccountError("token-expired");
  const [taken] = await getDb().select({ id: admins.id }).from(admins).where(and(eq(admins.email, row.newEmail), ne(admins.id, admin.id))).limit(1);
  if (taken) throw new AdminAccountError("email-taken");
  const consumed = await getDb().transaction(async (tx) => {
    if (!(await consumeEmailToken(tx, row.id, now))) return false;
    await tx.update(admins).set({ email: row.newEmail, updatedAt: now }).where(eq(admins.id, admin.id));
    await tx.delete(adminSessions).where(and(eq(adminSessions.adminId, admin.id), ne(adminSessions.id, sessionId)));
    return true;
  });
  if (!consumed) throw new AdminAccountError("token-used");
  await recordEvent(admin.id, "email_changed");
}

export async function requestAdminEmailRecovery() {
  if (!(await allowAdminAttempt("recovery", "owner"))) return "limited" as const;
  const recovery = adminRecoveryEmail();
  if (!recovery) return "unconfigured" as const;
  const owners = await getDb()
    .select({ email: admins.email, role: admins.role })
    .from(admins)
    .where(and(eq(admins.active, true), ne(admins.role, "staff" as AdminRole)));
  const lines = owners
    .filter((owner) => owner.role === "owner" || owner.role === "admin")
    .map((owner) => `${owner.role === "owner" ? "Owner" : "Admin"}: ${owner.email}`);
  const sent = await sendAdminEmail(
    recovery,
    "TouchTel administrator login recovery",
    lines.length
      ? `A login recovery request was received for TouchTel.\n\nActive administrator login emails:\n${lines.join("\n")}\n\nThis message was sent only to the configured recovery address. If you did not request this, please review your account security.`
      : "A login recovery request was received for TouchTel. No active administrator accounts were found. Please contact support@touchtel.ca or (416) 291-9800.",
  );
  if (sent === "not-configured") return "email-unavailable" as const;
  if (sent === "failed") return "email-unavailable" as const;
  return "sent" as const;
}

export async function revokeOtherAdminSessions(admin: AdminSessionUser) {
  if (!admin.sessionId) throw new AdminAccountError("unavailable");
  await getDb().delete(adminSessions).where(and(eq(adminSessions.adminId, admin.id), ne(adminSessions.id, admin.sessionId)));
  await recordEvent(admin.id, "sessions_revoked");
}

export async function revokeAllAdminSessions(adminId: string) {
  await getDb().delete(adminSessions).where(eq(adminSessions.adminId, adminId));
  await recordEvent(adminId, "signed_out_everywhere");
}
