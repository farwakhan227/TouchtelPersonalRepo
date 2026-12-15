import { and, eq, isNull } from 'drizzle-orm';
import { getDb } from '@/db';
import { customers, orders, repairBookings } from '@/db/schema';
import { hashPassword } from '@/lib/server/password';
import { customerSessionCookieOptions } from '@/lib/server/customer-auth';
import { issueGuestAccountLink } from '@/lib/server/customers/guest-account-link';
import type { NextResponse } from 'next/server';

// Called only after a successful, non-replayed guest creation. Never match old
// resources by email, and never issue an account session. A new email stays
// unverified until the customer opens the link we email them.
export async function convertGuest(resource: 'order' | 'repair', number: string, response: NextResponse, request: Request): Promise<{ accountUrl?: string }> {
  const db = getDb();
  const table = resource === 'order' ? orders : repairBookings;
  const numberColumn = resource === 'order' ? orders.orderNumber : repairBookings.repairNumber;
  const [row] = await db.select({ id: table.id, customerId: table.customerId, email: table.customerEmail, name: table.customerName, phone: table.customerPhone }).from(table).where(eq(numberColumn, number)).limit(1);
  if (!row || row.customerId) return {};
  const email = row.email.trim().toLowerCase();
  let [customer] = await db.select().from(customers).where(eq(customers.email, email)).limit(1);
  let created = false;
  if (!customer) {
    const id = crypto.randomUUID();
    try {
      await db.insert(customers).values({ id, email, name: row.name, phone: row.phone, passwordHash: await hashPassword(crypto.randomUUID() + crypto.randomUUID()) });
      created = true;
    } catch (error) {
      // A competing request may have inserted the unique email first.
      [customer] = await db.select().from(customers).where(eq(customers.email, email)).limit(1);
      if (!customer) throw error;
    }
    if (created) [customer] = await db.select().from(customers).where(eq(customers.id, id)).limit(1);
  }
  if (!customer?.active) return {};
  await db.update(table).set({ customerId: customer.id }).where(and(eq(table.id, row.id), isNull(table.customerId)));
  response.cookies.set(resource === 'order' ? 'repair_access' : 'order_access', '', customerSessionCookieOptions(0));
  if (!created) return {};
  try {
    const accountUrl = await issueGuestAccountLink({ id: customer.id, email, name: row.name }, request);
    return { accountUrl };
  } catch {
    console.error("Account link was not created");
    return {};
  }
}
