import { and, eq, gt, sql } from "drizzle-orm";
import { getDb } from "@/db";
import { isRetryableLock } from "@/db/result";
import { adminRateLimits } from "@/db/schema";
import { hashSessionToken } from "@/lib/server/session";

const LIMITS = {
  login: { max: 8, windowMs: 15 * 60 * 1000 },
  "forgot-password": { max: 5, windowMs: 60 * 60 * 1000 },
  recovery: { max: 3, windowMs: 60 * 60 * 1000 },
  reset: { max: 10, windowMs: 60 * 60 * 1000 },
  "email-confirm": { max: 10, windowMs: 60 * 60 * 1000 },
  "invite-accept": { max: 10, windowMs: 60 * 60 * 1000 },
  "customer-login": { max: 8, windowMs: 15 * 60 * 1000 },
  "customer-login-ip": { max: 30, windowMs: 15 * 60 * 1000 },
  "customer-register": { max: 20, windowMs: 60 * 60 * 1000 },
  "customer-activate": { max: 10, windowMs: 60 * 60 * 1000 },
  "customer-password-otp": { max: 5, windowMs: 60 * 60 * 1000 },
  "customer-password-otp-ip": { max: 20, windowMs: 60 * 60 * 1000 },
  "customer-password-verify": { max: 10, windowMs: 15 * 60 * 1000 },
  "admin-password-otp": { max: 5, windowMs: 60 * 60 * 1000 },
  "admin-password-otp-ip": { max: 20, windowMs: 60 * 60 * 1000 },
  "admin-password-verify": { max: 10, windowMs: 15 * 60 * 1000 },
  "admin-login-code": { max: 12, windowMs: 15 * 60 * 1000 },
  "admin-login-resend": { max: 6, windowMs: 15 * 60 * 1000 },
} as const;

export type AdminRateAction = keyof typeof LIMITS;

const ADDRESS_PATTERN = /^(?:\d{1,3}\.){3}\d{1,3}$|^[0-9a-f:]{2,80}$/i;
const CLAIM_ATTEMPTS = 8;

export const rateLimits = LIMITS;

async function subjectHashFor(action: AdminRateAction, subject: string) {
  return hashSessionToken(`${action}:${subject.trim().toLowerCase()}`);
}

function isAddress(value: string) {
  return ADDRESS_PATTERN.test(value) && !value.includes(" ") && value.length <= 80;
}

/** Address seen by the app. A proxy-supplied real IP wins over a client-prepended forwarded list. */
export function requestClientAddress(request: Request) {
  const real = request.headers.get("x-real-ip")?.trim() ?? "";
  if (isAddress(real)) return real.toLowerCase();
  const forwarded = (request.headers.get("x-forwarded-for") ?? "")
    .split(",")
    .map((part) => part.trim())
    .filter(Boolean);
  for (let index = forwarded.length - 1; index >= 0; index -= 1) {
    const part = forwarded[index] ?? "";
    if (isAddress(part)) return part.toLowerCase();
  }
  return "unknown";
}

/** Login bucket is the client address plus the email, so one network cannot freeze another network's account. */
export function customerAccountKey(address: string, email: string) {
  const account = email.trim().toLowerCase() || "blank";
  return `${address.trim().toLowerCase()}|${account}`;
}

async function pruneRateLimits() {
  const cutoff = new Date(Date.now() - 2 * 24 * 60 * 60 * 1000).toISOString();
  try {
    await getDb().delete(adminRateLimits).where(sql`${adminRateLimits.createdAt} < ${cutoff}`);
  } catch (error) {
    if (!isRetryableLock(error)) throw error;
  }
}

/**
 * Insert one windowed attempt if the subject is still under its limit.
 * The count and insert run in one transaction with a row lock so two
 * database connections cannot both pass the same slot.
 */
export async function claimRateLimit(action: AdminRateAction, subject: string) {
  const limit = LIMITS[action];
  const subjectHash = await subjectHashFor(action, subject);
  const id = crypto.randomUUID();
  await pruneRateLimits();
  for (let attempt = 0; attempt < CLAIM_ATTEMPTS; attempt += 1) {
    const since = new Date(Date.now() - limit.windowMs).toISOString();
    const now = new Date().toISOString();
    try {
      const claimed = await getDb().transaction(async (tx) => {
        const existing = await tx
          .select({ id: adminRateLimits.id })
          .from(adminRateLimits)
          .where(and(eq(adminRateLimits.action, action), eq(adminRateLimits.subjectHash, subjectHash), gt(adminRateLimits.createdAt, since)))
          .for("update");
        if (existing.length >= limit.max) return false;
        await tx.insert(adminRateLimits).values({ id, action, subjectHash, createdAt: now });
        return true;
      });
      return claimed ? id : null;
    } catch (error) {
      if (!isRetryableLock(error) || attempt === CLAIM_ATTEMPTS - 1) {
        if (isRetryableLock(error)) return null;
        throw error;
      }
    }
  }
  return null;
}

export async function releaseRateLimit(id: string) {
  await getDb().delete(adminRateLimits).where(eq(adminRateLimits.id, id));
}

export async function allowAdminAttempt(action: AdminRateAction, subject: string) {
  return (await claimRateLimit(action, subject)) !== null;
}
