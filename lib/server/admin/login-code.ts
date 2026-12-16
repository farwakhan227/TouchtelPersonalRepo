import { and, eq } from "drizzle-orm";
import { getDb } from "@/db";
import { affectedRows } from "@/db/result";
import { adminLoginCodes, admins } from "@/db/schema";
import { sendAdminEmail } from "@/lib/server/admin/mail";
import { hashPassword, verifyPassword } from "@/lib/server/password";
import { configuredAppOrigin } from "@/lib/server/public-url";
import { createSessionToken, hashSessionToken, sessionCookieBase } from "@/lib/server/session";

export const ADMIN_LOGIN_CHALLENGE_COOKIE = "admin_login_challenge";

const CODE_TTL_MS = 10 * 60 * 1000;
const RESEND_COOLDOWN_MS = 30 * 1000;
const MAX_ATTEMPTS = 5;
/** The real store. A fixed test code is never allowed here, even if the setting is present by mistake. */
const LIVE_HOSTS = new Set(["touchtel.ca", "www.touchtel.ca"]);

export function adminLoginChallengeCookieOptions(maxAge = CODE_TTL_MS / 1000) {
  return { ...sessionCookieBase(), maxAge, path: "/" };
}

/**
 * Fixed test code, from ADMIN_LOGIN_FIXED_CODE in .env (local and prod.touchtel.ca only).
 * It comes from the server's own settings, never from the request, and is ignored on the live store.
 */
function fixedLoginCode() {
  const value = process.env.ADMIN_LOGIN_FIXED_CODE?.trim() ?? "";
  if (!/^\d{4}$/.test(value)) return null;
  try {
    const origin = configuredAppOrigin();
    if (origin && LIVE_HOSTS.has(new URL(origin).hostname)) return null;
  } catch {
    return null;
  }
  return value;
}

function randomCode() {
  const limit = 10_000;
  const range = 0x1_0000_0000;
  const cutoff = range - (range % limit);
  const bytes = new Uint32Array(1);
  let value = 0;
  do {
    crypto.getRandomValues(bytes);
    value = bytes[0] ?? 0;
  } while (value >= cutoff);
  return String(value % limit).padStart(4, "0");
}

export function maskEmail(email: string) {
  const [local = "", domain = ""] = email.split("@");
  return `${local.slice(0, 2)}${"*".repeat(Math.max(1, local.length - 2))}@${domain}`;
}

async function deliverCode(admin: { email: string; name: string }, code: string) {
  return sendAdminEmail(
    admin.email,
    "Your TouchTel admin sign-in code",
    `Hello ${admin.name},\n\nYour administrator sign-in code is: ${code}\n\nThis code expires in 10 minutes. TouchTel will never ask you to share this code with anyone.\n\nIf you did not try to sign in, please change your password.`,
  );
}

export type LoginCodeStart = { status: "sent"; token: string } | { status: "unavailable" };

/** Create a pending sign-in for an admin whose password was correct, and email the code. */
export async function startAdminLoginCode(
  admin: { id: string; email: string; name: string },
  nextPath: string,
): Promise<LoginCodeStart> {
  const db = getDb();
  const code = fixedLoginCode() ?? randomCode();
  const token = createSessionToken();
  const now = new Date();
  await db.delete(adminLoginCodes).where(eq(adminLoginCodes.adminId, admin.id));
  await db.insert(adminLoginCodes).values({
    id: crypto.randomUUID(),
    adminId: admin.id,
    challengeHash: await hashSessionToken(token),
    codeHash: await hashPassword(code),
    nextPath: nextPath || null,
    attempts: 0,
    sentAt: now.toISOString(),
    expiresAt: new Date(now.getTime() + CODE_TTL_MS).toISOString(),
  });
  const sent = await deliverCode(admin, code);
  // With the fixed test code the email is a courtesy: a bad test mailbox must not lock the tester out.
  if (sent !== "sent" && !fixedLoginCode()) {
    await db.delete(adminLoginCodes).where(eq(adminLoginCodes.adminId, admin.id));
    return { status: "unavailable" };
  }
  return { status: "sent", token };
}

async function pendingByToken(token: string) {
  if (!token || token.length > 200) return null;
  const [row] = await getDb()
    .select({
      id: adminLoginCodes.id,
      adminId: adminLoginCodes.adminId,
      codeHash: adminLoginCodes.codeHash,
      nextPath: adminLoginCodes.nextPath,
      attempts: adminLoginCodes.attempts,
      sentAt: adminLoginCodes.sentAt,
      expiresAt: adminLoginCodes.expiresAt,
      email: admins.email,
      name: admins.name,
      active: admins.active,
    })
    .from(adminLoginCodes)
    .innerJoin(admins, eq(admins.id, adminLoginCodes.adminId))
    .where(eq(adminLoginCodes.challengeHash, await hashSessionToken(token)))
    .limit(1);
  return row ?? null;
}

/** For the code page: the masked email, or null when there is no live pending sign-in. */
export async function pendingLoginInfo(token: string) {
  const row = await pendingByToken(token);
  if (!row || !row.active || row.expiresAt <= new Date().toISOString()) return null;
  const waitSeconds = Math.max(0, Math.ceil((Date.parse(row.sentAt) + RESEND_COOLDOWN_MS - Date.now()) / 1000));
  return { email: maskEmail(row.email), waitSeconds };
}

export type LoginCodeResend = { status: "sent" | "cooldown" | "expired" | "unavailable" };

export async function resendAdminLoginCode(token: string): Promise<LoginCodeResend> {
  const row = await pendingByToken(token);
  if (!row || !row.active) return { status: "expired" };
  const now = Date.now();
  if (Date.parse(row.expiresAt) <= now) return { status: "expired" };
  if (Date.parse(row.sentAt) > now - RESEND_COOLDOWN_MS) return { status: "cooldown" };
  const code = fixedLoginCode() ?? randomCode();
  await getDb()
    .update(adminLoginCodes)
    .set({
      codeHash: await hashPassword(code),
      attempts: 0,
      sentAt: new Date(now).toISOString(),
      expiresAt: new Date(now + CODE_TTL_MS).toISOString(),
    })
    .where(eq(adminLoginCodes.id, row.id));
  const sent = await deliverCode({ email: row.email, name: row.name }, code);
  return { status: sent === "sent" || fixedLoginCode() ? "sent" : "unavailable" };
}

export type LoginCodeVerify =
  | { status: "verified"; adminId: string; nextPath: string }
  | { status: "invalid" | "expired" | "too-many" };

export async function verifyAdminLoginCode(token: string, codeInput: string): Promise<LoginCodeVerify> {
  const row = await pendingByToken(token);
  if (!row || !row.active) return { status: "expired" };
  const db = getDb();
  if (Date.parse(row.expiresAt) <= Date.now()) {
    await db.delete(adminLoginCodes).where(eq(adminLoginCodes.id, row.id));
    return { status: "expired" };
  }
  if (row.attempts >= MAX_ATTEMPTS) return { status: "too-many" };
  const code = codeInput.replace(/\s+/g, "");
  if (!/^\d{4}$/.test(code)) return { status: "invalid" };
  if (!(await verifyPassword(code, row.codeHash))) {
    const attempts = row.attempts + 1;
    await db.update(adminLoginCodes).set({ attempts }).where(eq(adminLoginCodes.id, row.id));
    return { status: attempts >= MAX_ATTEMPTS ? "too-many" : "invalid" };
  }
  // One use: delete the row, and only continue if this request was the one that deleted it.
  const deleted = await db.delete(adminLoginCodes).where(and(eq(adminLoginCodes.id, row.id), eq(adminLoginCodes.attempts, row.attempts)));
  if (affectedRows(deleted) !== 1) return { status: "invalid" };
  return { status: "verified", adminId: row.adminId, nextPath: row.nextPath ?? "" };
}
