import { eq } from "drizzle-orm";
import { cookies } from "next/headers";
import { getDb } from "@/db";
import { customerSessions, customers } from "@/db/schema";
import { hashPassword, verifyPassword } from "@/lib/server/password";
import {
  createSessionToken,
  hashSessionToken,
  SESSION_MAX_AGE_SECONDS,
  sessionCookieBase,
  sessionExpiresAt,
} from "@/lib/server/session";

/** Future customer accounts only. This cookie never authorizes /admin. */
export const CUSTOMER_SESSION_COOKIE = "customer_session";
export const GUEST_SESSION_COOKIE = "customer_guest_session";

export type CustomerSessionUser = {
  id: string;
  name: string;
  email: string;
  phone: string | null;
};

let dummyPasswordHash: Promise<string> | null = null;

function getDummyPasswordHash(): Promise<string> {
  dummyPasswordHash ??= hashPassword("not-a-real-customer-password");
  return dummyPasswordHash;
}

export function customerSessionCookieOptions(maxAge = SESSION_MAX_AGE_SECONDS) {
  return { ...sessionCookieBase(), maxAge };
}

export type CustomerLoginFailure = "unknown-email" | "wrong-password" | "unavailable";

export async function authenticateCustomer(email: string, password: string): Promise<CustomerSessionUser | CustomerLoginFailure> {
  const normalizedEmail = email.trim().toLowerCase();
  if (!normalizedEmail || !password) return "unavailable";

  const [customer] = await getDb().select().from(customers).where(eq(customers.email, normalizedEmail)).limit(1);
  const passwordHash = customer?.passwordHash ?? (await getDummyPasswordHash());
  const passwordMatches = await verifyPassword(password, passwordHash);
  if (!customer) return "unknown-email";
  if (!customer.active) return "unavailable";
  if (!passwordMatches) return "wrong-password";

  return {
    id: customer.id,
    name: customer.name,
    email: customer.email,
    phone: customer.phone,
  };
}

export async function createCustomerSession(customerId: string, guest = false): Promise<string> {
  const token = createSessionToken();
  await getDb().insert(customerSessions).values({
    id: crypto.randomUUID(),
    customerId,
    tokenHash: await hashSessionToken(guest ? `guest:${token}` : token),
    expiresAt: sessionExpiresAt(),
  });
  return token;
}

export async function getCurrentCustomer(): Promise<CustomerSessionUser | null> {
  const jar = await cookies();
  const fullToken = jar.get(CUSTOMER_SESSION_COOKIE)?.value;
  const token = fullToken ?? jar.get(GUEST_SESSION_COOKIE)?.value;
  if (!token) return null;

  const db = getDb();
  const [row] = await db
    .select({
      sessionId: customerSessions.id,
      expiresAt: customerSessions.expiresAt,
      id: customers.id,
      name: customers.name,
      email: customers.email,
      phone: customers.phone,
      active: customers.active,
      emailVerifiedAt: customers.emailVerifiedAt,
    })
    .from(customerSessions)
    .innerJoin(customers, eq(customers.id, customerSessions.customerId))
    .where(eq(customerSessions.tokenHash, await hashSessionToken(fullToken ? token : `guest:${token}`)))
    .limit(1);

  if (!row) return null;
  // Guest tokens never authorize profile, account history, or account mutations.
  if (!fullToken && !row.emailVerifiedAt) return null;
  if (!row.active || row.expiresAt <= new Date().toISOString()) {
    await db.delete(customerSessions).where(eq(customerSessions.id, row.sessionId));
    return null;
  }

  return { id: row.id, name: row.name, email: row.email, phone: row.phone };
}

export async function destroyCustomerSession(): Promise<void> {
  const jar = await cookies();
  for (const name of [CUSTOMER_SESSION_COOKIE, GUEST_SESSION_COOKIE]) {
    const token = jar.get(name)?.value;
    if (!token) continue;
    await getDb().delete(customerSessions).where(eq(customerSessions.tokenHash,
      await hashSessionToken(name === GUEST_SESSION_COOKIE ? `guest:${token}` : token)));
  }
}
