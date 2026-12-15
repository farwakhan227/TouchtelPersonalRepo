import { and, eq, gt, inArray } from "drizzle-orm";
import { cookies } from "next/headers";
import type { NextResponse } from "next/server";
import { getDb } from "@/db";
import { repairAccessGrants, repairBookings } from "@/db/schema";
import { isRepairNumber } from "@/lib/repairs/status";
import { createSessionToken, hashSessionToken, SESSION_MAX_AGE_SECONDS, sessionCookieBase, sessionExpiresAt } from "@/lib/server/session";

export const REPAIR_ACCESS_COOKIE = "repair_access";

export async function grantRepairAccess(repairId: string) {
  const token = createSessionToken();
  await getDb().insert(repairAccessGrants).values({
    id: crypto.randomUUID(),
    repairId,
    tokenHash: await hashSessionToken(token),
    expiresAt: sessionExpiresAt(),
  });
  return token;
}

export function rememberRepairAccess(response: NextResponse, existingValue: string, token: string) {
  const tokens = existingValue.split(".").filter((part) => /^[A-Za-z0-9_-]{20,200}$/.test(part));
  tokens.push(token);
  response.cookies.set(REPAIR_ACCESS_COOKIE, tokens.slice(-8).join("."), {
    ...sessionCookieBase(),
    maxAge: SESSION_MAX_AGE_SECONDS,
  });
}

async function accessTokens() {
  const jar = await cookies();
  return (jar.get(REPAIR_ACCESS_COOKIE)?.value ?? "").split(".").filter((part) => /^[A-Za-z0-9_-]{20,200}$/.test(part)).slice(-8);
}

export async function hasRepairAccessGrant(repairId: string) {
  const tokens = await accessTokens();
  if (!tokens.length) return false;
  const hashes = await Promise.all(tokens.map((token) => hashSessionToken(token)));
  const [grant] = await getDb()
    .select({ id: repairAccessGrants.id })
    .from(repairAccessGrants)
    .where(and(eq(repairAccessGrants.repairId, repairId), inArray(repairAccessGrants.tokenHash, hashes), gt(repairAccessGrants.expiresAt, new Date().toISOString())))
    .limit(1);
  return Boolean(grant);
}

export async function repairIdForNumber(repairNumber: string) {
  if (!isRepairNumber(repairNumber)) return null;
  const [row] = await getDb().select({ id: repairBookings.id }).from(repairBookings).where(eq(repairBookings.repairNumber, repairNumber)).limit(1);
  return row?.id ?? null;
}
