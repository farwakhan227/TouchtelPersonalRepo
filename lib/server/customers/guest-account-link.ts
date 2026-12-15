import { and, eq, isNull, sql } from "drizzle-orm";
import { getDb } from "@/db";
import { affectedRows } from "@/db/result";
import { customerEmailVerifications, customers } from "@/db/schema";
import { hashPassword } from "@/lib/server/password";
import { sendTextEmail } from "@/lib/server/mail";
import { publicURL } from "@/lib/server/public-url";
import { createSessionToken, hashSessionToken } from "@/lib/server/session";
import { CustomerAuthError } from "@/lib/server/customers/errors";
import { customerPassword } from "@/lib/server/customers/validation";

const LINK_TTL_MS = 1000 * 60 * 60 * 24;
const TOKEN_PREFIX = "acct.";

async function sendEmail(email: string, _name: string, subject: string, text: string) {
  const sent = await sendTextEmail(email, subject, text);
  return sent === "sent";
}

export async function issueGuestAccountLink(
  customer: { id: string; email: string; name: string },
  request: Request,
): Promise<string> {
  const token = `${TOKEN_PREFIX}${createSessionToken()}`;
  const expiresAt = new Date(Date.now() + LINK_TTL_MS).toISOString();
  const db = getDb();
  await db
    .delete(customerEmailVerifications)
    .where(and(eq(customerEmailVerifications.customerId, customer.id), isNull(customerEmailVerifications.usedAt)));
  await db.insert(customerEmailVerifications).values({
    id: crypto.randomUUID(),
    customerId: customer.id,
    tokenHash: await hashSessionToken(token),
    expiresAt,
  });
  const verifyUrl = publicURL("/account/activate", request);
  verifyUrl.searchParams.set("token", token);
  const link = verifyUrl.toString();
  const sent = await sendEmail(
    customer.email,
    customer.name,
    "Create your TouchTel login",
    `Hello ${customer.name},\n\nThank you for choosing TouchTel. If you would like a TouchTel login, use the link below to verify your email and choose a password.\n\nCreate my login: ${link}\n\nThis link expires in 24 hours. If you do not want an account, no action is needed.`,
  );
  if (!sent) console.error("Account link email was not accepted");
  return link;
}

type LinkRow = {
  id: string;
  customerId: string;
  expiresAt: string;
  usedAt: string | null;
  email: string;
  emailVerifiedAt: string | null;
  active: boolean | number | null;
};

async function loadLink(token: string): Promise<LinkRow | "invalid"> {
  if (!token.startsWith(TOKEN_PREFIX) || token.length > 200) return "invalid";
  const tokenHash = await hashSessionToken(token);
  const [row] = await getDb()
    .select({
      id: customerEmailVerifications.id,
      customerId: customerEmailVerifications.customerId,
      expiresAt: customerEmailVerifications.expiresAt,
      usedAt: customerEmailVerifications.usedAt,
      email: customers.email,
      emailVerifiedAt: customers.emailVerifiedAt,
      active: customers.active,
    })
    .from(customerEmailVerifications)
    .innerJoin(customers, eq(customers.id, customerEmailVerifications.customerId))
    .where(eq(customerEmailVerifications.tokenHash, tokenHash))
    .limit(1);
  if (!row?.active) return "invalid";
  return row;
}

function linkStatus(row: LinkRow, now: string): "ready" | "used" | "expired" {
  if (row.usedAt) return "used";
  if (row.expiresAt <= now) return "expired";
  return "ready";
}

export async function previewGuestAccountLink(token: string): Promise<
  | { status: "ready"; email: string }
  | { status: "invalid" | "expired" | "used" }
> {
  const row = await loadLink(token);
  if (row === "invalid") return { status: "invalid" };
  const now = new Date().toISOString();
  const status = linkStatus(row, now);
  if (status !== "ready") return { status };
  if (!row.emailVerifiedAt) {
    await getDb()
      .update(customers)
      .set({ emailVerifiedAt: now, updatedAt: now })
      .where(eq(customers.id, row.customerId));
  }
  return { status: "ready", email: row.email };
}

export async function setGuestAccountPassword(
  token: string,
  password: unknown,
  confirmPassword: unknown,
): Promise<{ status: "activated"; email: string } | { status: "invalid" | "expired" | "used" }> {
  const nextPassword = customerPassword(password);
  if (nextPassword !== String(confirmPassword ?? "")) throw new CustomerAuthError("password-mismatch");
  const row = await loadLink(token);
  if (row === "invalid") return { status: "invalid" };
  const now = new Date().toISOString();
  const status = linkStatus(row, now);
  if (status !== "ready") return { status };

  const passwordHash = await hashPassword(nextPassword);
  const consumed = await getDb().transaction(async (tx) => {
    const updated = await tx
      .update(customerEmailVerifications)
      .set({ usedAt: now })
      .where(
        and(
          eq(customerEmailVerifications.id, row.id),
          isNull(customerEmailVerifications.usedAt),
          sql`${customerEmailVerifications.expiresAt} > ${now}`,
        ),
      );
    if (affectedRows(updated) !== 1) return false;
    await tx
      .update(customers)
      .set({ emailVerifiedAt: now, passwordHash, updatedAt: now })
      .where(eq(customers.id, row.customerId));
    return true;
  });
  if (!consumed) return { status: "used" };
  return { status: "activated", email: row.email };
}
