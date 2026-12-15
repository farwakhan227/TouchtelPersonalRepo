import { eq } from "drizzle-orm";
import { getDb } from "@/db";
import { customers } from "@/db/schema";
import { getCurrentCustomer } from "@/lib/server/customer-auth";
import { hashPassword } from "@/lib/server/password";
import { createSessionToken } from "@/lib/server/session";
import { normalizeCanadianCountry, normalizeCanadianPostalCode, normalizeCanadianProvince } from "@/lib/address/canada";
import { CustomerAuthError } from "@/lib/server/customers/errors";
import {
  cleanCustomerText,
  customerEmail,
  customerPassword,
  customerPhone,
  optionalAddress,
  requireCustomerText,
} from "@/lib/server/customers/validation";

export type CustomerProfile = {
  id: string;
  name: string;
  email: string;
  phone: string | null;
  addressLine1: string | null;
  addressLine2: string | null;
  city: string | null;
  region: string | null;
  postalCode: string | null;
  country: string | null;
  emailVerifiedAt: string | null;
};

function errorText(error: unknown): string {
  if (!error || typeof error !== "object") return String(error ?? "");
  const current = error instanceof Error ? error.message : "";
  const cause = "cause" in error ? errorText(error.cause) : "";
  return `${current} ${cause}`;
}

function isUniqueEmail(error: unknown) {
  const message = errorText(error);
  return /unique/i.test(message) && /email/i.test(message);
}

export async function registerCustomer(input: {
  name: unknown;
  email: unknown;
  phone: unknown;
  password: unknown;
  confirmPassword: unknown;
}) {
  const name = requireCustomerText(input.name, 120, 2, "invalid-name");
  const email = customerEmail(input.email);
  const phone = customerPhone(input.phone, true);
  const password = customerPassword(input.password);
  if (password !== String(input.confirmPassword ?? "")) throw new CustomerAuthError("password-mismatch");

  const id = crypto.randomUUID();
  try {
    await getDb().insert(customers).values({
      id,
      name,
      email,
      phone,
      passwordHash: await hashPassword(password),
      active: true,
    });
  } catch (error) {
    if (isUniqueEmail(error)) throw new CustomerAuthError("email-taken");
    console.error("Customer registration failed");
    throw new CustomerAuthError("unavailable");
  }

  return { id, name, email, phone };
}

export async function getCustomerProfile(): Promise<CustomerProfile | null> {
  const session = await getCurrentCustomer();
  if (!session) return null;
  const [row] = await getDb()
    .select({
      id: customers.id,
      name: customers.name,
      email: customers.email,
      phone: customers.phone,
      addressLine1: customers.street,
      addressLine2: customers.unit,
      city: customers.city,
      region: customers.region,
      postalCode: customers.postalCode,
      country: customers.country,
      emailVerifiedAt: customers.emailVerifiedAt,
      active: customers.active,
    })
    .from(customers)
    .where(eq(customers.id, session.id))
    .limit(1);
  if (!row?.active) return null;
  const { active: _active, ...profile } = row;
  return profile;
}

export async function updateCustomerProfile(customerId: string, input: {
  name: unknown;
  phone: unknown;
  addressLine1: unknown;
  addressLine2: unknown;
  city: unknown;
  region: unknown;
  postalCode: unknown;
  country: unknown;
}) {
  const name = requireCustomerText(input.name, 120, 2, "invalid-name");
  const phone = customerPhone(input.phone, true);
  const addressLine1 = optionalAddress(input.addressLine1, 200, 4, "invalid-address");
  const addressLine2 = optionalAddress(input.addressLine2, 120, 1, "invalid-address");
  const city = optionalAddress(input.city, 80, 2, "invalid-city");
  const regionInput = cleanCustomerText(input.region, 80);
  const postalInput = cleanCustomerText(input.postalCode, 20);
  const countryInput = cleanCustomerText(input.country, 80);
  const addressStarted = Boolean(addressLine1 || addressLine2 || city || regionInput || postalInput || countryInput);
  let region: string | null = null;
  let postalCode: string | null = null;
  let country: string | null = null;
  if (addressStarted) {
    if (!addressLine1) throw new CustomerAuthError("invalid-address");
    if (!city) throw new CustomerAuthError("invalid-city");
    region = normalizeCanadianProvince(regionInput);
    postalCode = normalizeCanadianPostalCode(postalInput);
    country = normalizeCanadianCountry(countryInput);
    if (!region) throw new CustomerAuthError("invalid-region");
    if (!postalCode) throw new CustomerAuthError("invalid-postal");
    if (!country) throw new CustomerAuthError("invalid-country");
  }

  await getDb()
    .update(customers)
    .set({
      name,
      phone,
      street: addressLine1,
      unit: addressLine2,
      city,
      region,
      postalCode,
      country,
      updatedAt: new Date().toISOString(),
    })
    .where(eq(customers.id, customerId));
}

export async function linkGoogleCustomer(identity: { sub: string; email: string; name: string }) {
  if (!/^[A-Za-z0-9_-]{1,255}$/.test(identity.sub)) throw new CustomerAuthError("unavailable");
  const email = customerEmail(identity.email);
  const db = getDb();
  const [bySub] = await db.select().from(customers).where(eq(customers.googleSub, identity.sub)).limit(1);
  if (bySub) {
    if (!bySub.active) throw new CustomerAuthError("unavailable");
    return { id: bySub.id, name: bySub.name, email: bySub.email, phone: bySub.phone };
  }

  const [byEmail] = await db.select().from(customers).where(eq(customers.email, email)).limit(1);
  if (byEmail) {
    if (!byEmail.active) throw new CustomerAuthError("unavailable");
    if (byEmail.googleSub && byEmail.googleSub !== identity.sub) throw new CustomerAuthError("google-conflict");
    if (!byEmail.googleSub) {
      await db
        .update(customers)
        .set({ googleSub: identity.sub, updatedAt: new Date().toISOString() })
        .where(eq(customers.id, byEmail.id));
    }
    return { id: byEmail.id, name: byEmail.name, email: byEmail.email, phone: byEmail.phone };
  }

  const id = crypto.randomUUID();
  const givenName = identity.name.replace(/\s+/g, " ").trim().slice(0, 120);
  const name = givenName.length >= 2 ? givenName : "Customer";
  try {
    await db.insert(customers).values({
      id,
      name,
      email,
      phone: null,
      passwordHash: await hashPassword(createSessionToken()),
      googleSub: identity.sub,
      active: true,
    });
  } catch (error) {
    if (isUniqueEmail(error) || /google_sub/i.test(errorText(error))) {
      const [existing] = await db.select().from(customers).where(eq(customers.email, email)).limit(1);
      if (existing?.active && (!existing.googleSub || existing.googleSub === identity.sub)) {
        if (!existing.googleSub) {
          await db.update(customers).set({ googleSub: identity.sub, updatedAt: new Date().toISOString() }).where(eq(customers.id, existing.id));
        }
        return { id: existing.id, name: existing.name, email: existing.email, phone: existing.phone };
      }
    }
    console.error("Google customer link failed");
    throw new CustomerAuthError("unavailable");
  }

  return { id, name, email, phone: null };
}
