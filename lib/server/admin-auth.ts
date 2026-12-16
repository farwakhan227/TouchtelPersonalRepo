import { eq } from "drizzle-orm";
import { cookies } from "next/headers";
import { getDb } from "@/db";
import { type AdminRole, adminSessions, admins } from "@/db/schema";
import { hashPassword, verifyPassword } from "@/lib/server/password";
import {
  createSessionToken,
  hashSessionToken,
  SESSION_MAX_AGE_SECONDS,
  sessionCookieBase,
  sessionExpiresAt,
} from "@/lib/server/session";

export const ADMIN_SESSION_COOKIE = "admin_session";

export type AdminSessionUser = {
  id: string;
  name: string;
  email: string;
  role: AdminRole;
  sessionId?: string;
};

const ADMIN_ROLES = new Set<AdminRole>(["owner", "admin", "staff"]);

function isAdminRole(role: string): role is AdminRole {
  return ADMIN_ROLES.has(role as AdminRole);
}

let dummyPasswordHash: Promise<string> | null = null;

function getDummyPasswordHash(): Promise<string> {
  dummyPasswordHash ??= hashPassword("not-a-real-admin-password");
  return dummyPasswordHash;
}

/** No maxAge means a session cookie: the browser forgets it when it closes. Pass 0 to clear it. */
export function adminSessionCookieOptions(maxAge?: number) {
  return maxAge === undefined ? sessionCookieBase() : { ...sessionCookieBase(), maxAge };
}

/** How long a session survives after its tab reports closing, unless another tab or page keeps it alive. */
export const ADMIN_CLOSING_GRACE_MS = 20_000;

async function adminSessionTokenHash() {
  const token = (await cookies()).get(ADMIN_SESSION_COOKIE)?.value;
  return token ? hashSessionToken(token) : null;
}

/** A tab was closed or left: end the session shortly, unless a keepalive arrives first. */
export async function markAdminSessionClosing(): Promise<void> {
  const tokenHash = await adminSessionTokenHash();
  if (!tokenHash) return;
  const soon = new Date(Date.now() + ADMIN_CLOSING_GRACE_MS).toISOString();
  const db = getDb();
  const [row] = await db.select({ id: adminSessions.id, expiresAt: adminSessions.expiresAt }).from(adminSessions).where(eq(adminSessions.tokenHash, tokenHash)).limit(1);
  if (row && row.expiresAt > soon) await db.update(adminSessions).set({ expiresAt: soon }).where(eq(adminSessions.id, row.id));
}

/** An admin page is open: restore the normal session length if the session is still valid. */
export async function keepAdminSessionAlive(): Promise<boolean> {
  const tokenHash = await adminSessionTokenHash();
  if (!tokenHash) return false;
  const db = getDb();
  const [row] = await db.select({ id: adminSessions.id, expiresAt: adminSessions.expiresAt }).from(adminSessions).where(eq(adminSessions.tokenHash, tokenHash)).limit(1);
  if (!row || row.expiresAt <= new Date().toISOString()) return false;
  await db.update(adminSessions).set({ expiresAt: sessionExpiresAt() }).where(eq(adminSessions.id, row.id));
  return true;
}

export async function authenticateAdmin(email: string, password: string): Promise<AdminSessionUser | null> {
  const normalizedEmail = email.trim().toLowerCase();
  if (!normalizedEmail || !password) return null;

  const [admin] = await getDb().select().from(admins).where(eq(admins.email, normalizedEmail)).limit(1);
  const passwordHash = admin?.passwordHash ?? (await getDummyPasswordHash());
  const passwordMatches = await verifyPassword(password, passwordHash);
  if (!admin || !admin.active || !passwordMatches || !isAdminRole(admin.role)) return null;

  return {
    id: admin.id,
    name: admin.name,
    email: admin.email,
    role: admin.role,
  };
}

export async function createAdminSession(adminId: string): Promise<string> {
  const token = createSessionToken();
  const database = getDb();
  const now = new Date().toISOString();
  await database.insert(adminSessions).values({
    id: crypto.randomUUID(),
    adminId,
    tokenHash: await hashSessionToken(token),
    expiresAt: sessionExpiresAt(),
  });
  await database.update(admins).set({ lastLoginAt: now }).where(eq(admins.id, adminId));
  return token;
}

export async function getCurrentAdmin(): Promise<AdminSessionUser | null> {
  const token = (await cookies()).get(ADMIN_SESSION_COOKIE)?.value;
  if (!token) return null;

  const db = getDb();
  const [row] = await db
    .select({
      sessionId: adminSessions.id,
      expiresAt: adminSessions.expiresAt,
      id: admins.id,
      name: admins.name,
      email: admins.email,
      role: admins.role,
      active: admins.active,
    })
    .from(adminSessions)
    .innerJoin(admins, eq(admins.id, adminSessions.adminId))
    .where(eq(adminSessions.tokenHash, await hashSessionToken(token)))
    .limit(1);

  if (!row) return null;
  if (!row.active || !isAdminRole(row.role) || row.expiresAt <= new Date().toISOString()) {
    await db.delete(adminSessions).where(eq(adminSessions.id, row.sessionId));
    return null;
  }

  return { id: row.id, name: row.name, email: row.email, role: row.role, sessionId: row.sessionId };
}

export async function destroyAdminSession(): Promise<void> {
  const token = (await cookies()).get(ADMIN_SESSION_COOKIE)?.value;
  if (!token) return;
  await getDb().delete(adminSessions).where(eq(adminSessions.tokenHash, await hashSessionToken(token)));
}
