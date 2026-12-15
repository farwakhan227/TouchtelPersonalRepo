import { getCurrentCustomer } from "@/lib/server/customer-auth";
import { requestEmailVerification } from "@/lib/server/customers/verification";
import { publicOrigin } from "@/lib/server/public-url";
import { NextResponse } from "next/server";
import { getDb } from '@/db';
import { customerEmailVerifications } from '@/db/schema';
import { eq } from 'drizzle-orm';
import { hashSessionToken } from '@/lib/server/session';
import { consumeEmailVerification } from '@/lib/server/customers/verification';
import { createCustomerSession, destroyCustomerSession, CUSTOMER_SESSION_COOKIE, GUEST_SESSION_COOKIE, customerSessionCookieOptions } from '@/lib/server/customer-auth';

export async function GET(request: Request) {
  const token = new URL(request.url).searchParams.get('token') ?? '';
  if (!token || token.length > 200) return NextResponse.json({ error: 'invalid' }, { status: 400 });
  const [row] = await getDb().select({ customerId: customerEmailVerifications.customerId }).from(customerEmailVerifications).where(eq(customerEmailVerifications.tokenHash, await hashSessionToken(token))).limit(1);
  const result = await consumeEmailVerification(token);
  if (result !== 'verified' || !row) return NextResponse.json({ error: result }, { status: 400 });
  await destroyCustomerSession();
  const session = await createCustomerSession(row.customerId);
  const destination = new URL(request.url).searchParams.get('reset') === '1' ? '/account/settings' : '/account';
  const response = NextResponse.redirect(new URL(destination, publicOrigin(request)), 303);
  response.cookies.set(CUSTOMER_SESSION_COOKIE, session, customerSessionCookieOptions());
  response.cookies.set(GUEST_SESSION_COOKIE, '', customerSessionCookieOptions(0));
  return response;
}

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  const customer = await getCurrentCustomer();
  if (!customer) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const origin = publicOrigin(request);
  const result = await requestEmailVerification(customer.id, origin);
  if (result.status === "unavailable") return NextResponse.json(result, { status: 500 });
  return NextResponse.json(result);
}
