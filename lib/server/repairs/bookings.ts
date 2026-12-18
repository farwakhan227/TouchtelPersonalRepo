import { and, asc, desc, eq, inArray, sql } from "drizzle-orm";
import { getDb, type DatabaseTransaction } from "@/db";
import { affectedRows, isDuplicateKey } from "@/db/result";
import { admins, repairBookings, repairPayments, repairStatusHistory, storeCustomers } from "@/db/schema";
import { buildRepairInvoice } from "@/lib/admin/invoice";
import { replaceTorontoDate, torontoToday } from "@/lib/admin/calendar-date";
import { adminCan, canAssignRepairs, canEditOrderDetails, canUpdateRepair } from "@/lib/admin/permissions";
import { defaultTaxRate, invoiceFooters } from "@/lib/server/catalog/settings";
import { calculateRepairTax, isRepairTaxMode, roundToCents, type RepairTaxMode } from "@/lib/repairs/tax";
import { normalizeCanadianCountry, normalizeCanadianPhone, normalizeCanadianPostalCode, normalizeCanadianProvince } from "@/lib/address/canada";
import {
  areServicesAllowed,
  brandsByDevice,
  deviceTypes,
  joinServices,
  serviceTypeMaxLength,
  splitServices,
  type DeviceType,
} from "@/lib/repair/catalog";
import {
  activeRepairStatuses,
  canTransitionRepair,
  isRepairNumber,
  isRepairStatus,
  repairRequestStatuses,
  type RepairStatus,
} from "@/lib/repairs/status";
import { getCurrentAdmin, type AdminSessionUser } from "@/lib/server/admin-auth";
import { hasUnsafeUploadName } from "@/lib/catalog/image-rules";
import { cleanText, formatCents, likeColumn, likePattern, optionalCents } from "@/lib/server/catalog/text";
import { getCurrentCustomer } from "@/lib/server/customer-auth";
import { grantRepairAccess, hasRepairAccessGrant } from "@/lib/server/repairs/access";
import { STORE_PICKUP_RETURN } from "@/lib/repairs/return-option";
import { RepairError } from "@/lib/server/repairs/errors";
import { queueRepairStatusNotice } from "@/lib/server/repairs/notify";
import { findOrCreateStoreCustomer } from "@/lib/server/customers/store";
import { sendTextEmail } from "@/lib/server/mail";
import { publicURL } from "@/lib/server/public-url";
import {
  readRepairPhoto,
  removeRepairPhoto,
  repairImageKind,
  repairPhotoByteLimit,
  repairPhotoContentType,
  saveRepairPhoto,
} from "@/lib/server/repairs/photo-storage";

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

export type CustomerRepairHistory = {
  status: RepairStatus;
  note: string | null;
  createdAt: string;
};

export type CustomerRepair = {
  repairNumber: string;
  createdAt: string;
  updatedAt: string;
  completedAt: string | null;
  customerName: string;
  deviceType: string;
  brand: string;
  model: string;
  serialNumber: string | null;
  serviceType: string;
  issueDescription: string;
  urgency: string;
  preferredDate: string | null;
  status: RepairStatus;
  estimatedCostCents: number | null;
  finalCostCents: number | null;
  customerNote: string | null;
  shippingAddress: string | null;
  hasPhoto: boolean;
  technicianName: string | null;
  history: CustomerRepairHistory[];
};

export type AdminRepairListRow = {
  id: string;
  repairNumber: string;
  createdAt: string;
  customerName: string;
  customerEmail: string;
  customerPhone: string;
  deviceType: string;
  brand: string;
  model: string;
  serviceType: string;
  status: RepairStatus;
  estimatedCostCents: number | null;
  assignedName: string | null;
  source: "online" | "walk-in";
};

type RepairRecord = typeof repairBookings.$inferSelect;

function localDate(now = new Date()) {
  return torontoToday(now);
}

function deviceOf(value: string): DeviceType | null {
  return (deviceTypes as readonly string[]).includes(value) ? (value as DeviceType) : null;
}

function servicesFromForm(form: FormData, extraAllowed: readonly string[] = []): string | null {
  const selected = form
    .getAll("service")
    .flatMap((value) => splitServices(cleanText(value, serviceTypeMaxLength)))
    .filter(Boolean);
  const joined = joinServices(selected);
  if (!joined || joined.length > serviceTypeMaxLength) return null;
  if (!areServicesAllowed(splitServices(joined), extraAllowed)) return null;
  return joined;
}

function shippingAddress(form: FormData) {
  const street = cleanText(form.get("shipping-street"), 200);
  if (!street) return null;
  const city = cleanText(form.get("shipping-city"), 100);
  const region = normalizeCanadianProvince(form.get("shipping-region"));
  const postal = normalizeCanadianPostalCode(form.get("shipping-postalCode"));
  const country = normalizeCanadianCountry(form.get("shipping-country"));
  if (!city || !region || !postal || !country) throw new RepairError("invalid");
  return [street, cleanText(form.get("shipping-unit"), 100), city, region, postal, country].filter(Boolean).join(", ").slice(0, 500);
}

function bookingInput(form: FormData) {
  const device = deviceOf(cleanText(form.get("device"), 40));
  const brand = cleanText(form.get("brand"), 40);
  const model = cleanText(form.get("model"), 100);
  const serial = cleanText(form.get("serial"), 80);
  const service = servicesFromForm(form);
  const issue = cleanText(form.get("issue"), 500);
  const name = cleanText(form.get("name"), 150);
  const phone = normalizeCanadianPhone(form.get("phone"));
  const email = cleanText(form.get("email"), 150).toLowerCase();
  const preferredDate = cleanText(form.get("preferredDate"), 10);
  const customerNote = cleanText(form.get("customerNote"), 500);
  if (!device || !brandsByDevice[device].includes(brand)) throw new RepairError("invalid");
  if (!model || !service) throw new RepairError("invalid");
  if (issue.length < 10 || !name || !phone || !EMAIL_PATTERN.test(email)) throw new RepairError("invalid");
  if (preferredDate && (!DATE_PATTERN.test(preferredDate) || preferredDate < localDate())) throw new RepairError("invalid");
  return {
    device,
    brand,
    model,
    serial: serial || null,
    service,
    issue,
    name,
    phone,
    email,
    preferredDate: preferredDate || null,
    customerNote: customerNote || null,
    shippingAddress: shippingAddress(form),
  };
}

async function photoFromForm(form: FormData, repairId: string) {
  const file = form.get("photo");
  if (!(file instanceof File) || file.size < 1) return null;
  const filename = file.name.toLowerCase();
  if (hasUnsafeUploadName(file.name) || filename.endsWith(".svg") || file.type === "image/svg+xml") throw new RepairError("photo-type");
  if (file.size > repairPhotoByteLimit()) throw new RepairError("photo-size");
  const bytes = new Uint8Array(await file.arrayBuffer());
  if (bytes.byteLength > repairPhotoByteLimit()) throw new RepairError("photo-size");
  const extension = repairImageKind(bytes);
  if (!extension) throw new RepairError("photo-type");
  const saved = await saveRepairPhoto(repairId, bytes, extension);
  if (!saved) throw new RepairError("unavailable");
  return saved;
}

async function allocateRepairNumber(tx: DatabaseTransaction, year: number) {
  const prefix = `TT-R-${year}-`;
  const [row] = await tx
    .select({ repairNumber: repairBookings.repairNumber })
    .from(repairBookings)
    .where(sql`${repairBookings.repairNumber} LIKE ${`${prefix}%`}`)
    .orderBy(desc(repairBookings.repairNumber))
    .limit(1)
    .for("update");
  const sequence = row?.repairNumber?.startsWith(prefix) ? Number(row.repairNumber.slice(prefix.length)) : 0;
  const next = Number.isInteger(sequence) ? sequence + 1 : 1;
  return `${prefix}${String(next).padStart(6, "0")}`;
}

export async function createRepairBooking(form: FormData, stagedPhotoPath: string | null = null) {
  if (stagedPhotoPath !== null) throw new RepairError("unavailable");
  const input = bookingInput(form);
  const customer = await getCurrentCustomer();
  const repairId = crypto.randomUUID();
  let photoPath: string | null = null;
  try {
    photoPath = await photoFromForm(form, repairId);
    for (let attempt = 0; attempt < 3; attempt += 1) {
      const now = new Date().toISOString();
      try {
        const repairNumber = await getDb().transaction(async (tx) => {
          const allocated = await allocateRepairNumber(tx, Number(now.slice(0, 4)));
          await tx.insert(repairBookings).values({
            id: repairId,
            repairNumber: allocated,
            customerId: customer?.id ?? null,
            customerName: input.name,
            customerEmail: input.email,
            customerPhone: input.phone,
            deviceType: input.device,
            brand: input.brand,
            model: input.model,
            serialNumber: input.serial,
            serviceType: input.service,
            issueDescription: input.issue,
            urgency: "Standard",
            preferredDate: input.preferredDate,
            photoPath,
            shippingAddress: input.shippingAddress,
            status: "submitted",
            customerNote: input.customerNote,
            createdAt: now,
            updatedAt: now,
          });
          await tx.insert(repairStatusHistory).values({
            id: crypto.randomUUID(),
            repairId,
            status: "submitted",
            createdAt: now,
          });
          return allocated;
        });
        const accessToken = await grantRepairAccess(repairId);
        await queueRepairStatusNotice({
          repairNumber,
          status: "submitted",
          customerEmail: input.email,
          customerVisibleNote: null,
        });
        return { repairNumber, customerId: customer?.id ?? null, accessToken };
      } catch (error) {
        if (attempt === 2 || !isDuplicateKey(error, "repair_number")) throw error;
      }
    }
  } catch (error) {
    if (photoPath) await removeRepairPhoto(photoPath);
    if (error instanceof RepairError) throw error;
    throw new RepairError("unavailable");
  }
  throw new RepairError("unavailable");
}

function walkInRepairInput(form: FormData) {
  const device = deviceOf(cleanText(form.get("device"), 40));
  const brand = cleanText(form.get("brand"), 40);
  const model = cleanText(form.get("model"), 100);
  const service = servicesFromForm(form);
  const issue = cleanText(form.get("issue"), 500);
  const customerNote = cleanText(form.get("customerNote"), 500);
  const mode = cleanText(form.get("customerMode"), 20) || "walk-in";
  if (!device || !brandsByDevice[device].includes(brand) || !model || !service || issue.length < 10) {
    throw new RepairError("invalid");
  }
  if (mode === "existing") {
    const storeCustomerId = cleanText(form.get("storeCustomerId"), 80);
    if (!/^[A-Za-z0-9-]{36}$/.test(storeCustomerId)) throw new RepairError("invalid-customer");
    return { device, brand, model, service, issue, customerNote: customerNote || null, customerMode: "existing" as const, storeCustomerId, name: "", phone: "", email: "", saveCustomer: false };
  }
  const name = cleanText(form.get("name"), 150);
  const phone = normalizeCanadianPhone(form.get("phone"));
  const email = cleanText(form.get("email"), 150).toLowerCase();
  if (name.length < 2) throw new RepairError("invalid-name");
  if (!phone) throw new RepairError("invalid-phone");
  if (email && !EMAIL_PATTERN.test(email)) throw new RepairError("invalid-email");
  const saveCustomer = mode === "new" && String(form.get("saveCustomer") ?? "1") !== "0";
  return {
    device, brand, model, service, issue, name, phone, email, customerNote: customerNote || null,
    customerMode: mode === "new" ? "new" as const : "walk-in" as const,
    storeCustomerId: "",
    saveCustomer,
  };
}

function repairTrackingUrl(repairNumber: string, request: Request) {
  const path = `/track?id=${encodeURIComponent(repairNumber)}`;
  try {
    return publicURL(path, request).toString();
  } catch {
    return path;
  }
}

async function sendWalkInTrackingEmail(input: { name: string; email: string }, repairNumber: string, trackingUrl: string) {
  if (!input.email) return "skipped" as const;
  const sent = await sendTextEmail(
    input.email,
    `TouchTel repair ${repairNumber}`,
    `Hello ${input.name},\n\nYour repair tracking ID is ${repairNumber}.\nTrack your repair: ${trackingUrl}\n`,
  );
  if (sent === "sent") return "sent" as const;
  if (sent === "not-configured") return "not-configured" as const;
  return "failed" as const;
}

export async function createWalkInRepair(form: FormData, request: Request) {
  const input = walkInRepairInput(form);
  const repairId = crypto.randomUUID();
  let photoPath: string | null = null;
  let repairNumber = "";
  let createdAt = "";
  let contact = { name: input.name, email: input.email, phone: input.phone };
  try {
    photoPath = await photoFromForm(form, repairId);
    for (let attempt = 0; attempt < 3; attempt += 1) {
      const now = new Date().toISOString();
      try {
        const saved = await getDb().transaction(async (tx) => {
          const linked = await repairStoreCustomer(tx, input);
          const allocated = await allocateRepairNumber(tx, Number(now.slice(0, 4)));
          await tx.insert(repairBookings).values({
            id: repairId,
            repairNumber: allocated,
            customerId: null,
            storeCustomerId: linked.storeCustomerId,
            customerName: linked.name,
            customerEmail: linked.email,
            customerPhone: linked.phone,
            deviceType: input.device,
            brand: input.brand,
            model: input.model,
            serialNumber: null,
            serviceType: input.service,
            issueDescription: input.issue,
            urgency: "Standard",
            preferredDate: null,
            photoPath,
            shippingAddress: null,
            source: "walk-in",
            status: "submitted",
            customerNote: input.customerNote,
            createdAt: now,
            updatedAt: now,
          });
          await tx.insert(repairStatusHistory).values({
            id: crypto.randomUUID(),
            repairId,
            status: "submitted",
            createdAt: now,
          });
          return { repairNumber: allocated, contact: linked, createdAt: now };
        });
        repairNumber = saved.repairNumber;
        contact = saved.contact;
        createdAt = saved.createdAt;
        break;
      } catch (error) {
        if (attempt === 2 || !isDuplicateKey(error, "repair_number")) throw error;
      }
    }
    if (!repairNumber) throw new RepairError("unavailable");
  } catch (error) {
    if (photoPath) await removeRepairPhoto(photoPath);
    if (error instanceof RepairError) throw error;
    throw new RepairError("unavailable");
  }
  const trackingUrl = repairTrackingUrl(repairNumber, request);
  const emailStatus = await sendWalkInTrackingEmail(contact, repairNumber, trackingUrl);
  const footers = await invoiceFooters();
  const invoice = buildRepairInvoice({
    repair: {
      repairNumber,
      createdAt,
      customerName: contact.name,
      customerEmail: contact.email,
      customerPhone: contact.phone,
      deviceType: input.device,
      brand: input.brand,
      model: input.model,
      serialNumber: null,
      serviceType: input.service,
      issueDescription: input.issue,
      estimatedCostCents: null,
      finalCostCents: null,
    },
    payments: [],
    footer: footers.repairInvoiceFooter,
  });
  return { repairNumber, repairId, trackingUrl, phone: contact.phone, emailStatus, invoice };
}

async function repairStoreCustomer(tx: DatabaseTransaction, input: ReturnType<typeof walkInRepairInput>) {
  if (input.customerMode === "existing") {
    const [row] = await tx.select().from(storeCustomers).where(eq(storeCustomers.id, input.storeCustomerId)).limit(1);
    if (!row) throw new RepairError("invalid-customer");
    if (!row.phone) throw new RepairError("invalid-phone");
    return { storeCustomerId: row.id, name: row.name, email: row.email ?? "", phone: row.phone };
  }
  if (input.customerMode === "new" && input.saveCustomer) {
    const storeCustomerId = await findOrCreateStoreCustomer(tx, { name: input.name, phone: input.phone, email: input.email || null });
    return { storeCustomerId, name: input.name, email: input.email, phone: input.phone };
  }
  return { storeCustomerId: null, name: input.name, email: input.email, phone: input.phone };
}

async function technicianNames(ids: string[]) {
  const names = new Map<string, string>();
  const unique = [...new Set(ids.filter(Boolean))];
  if (!unique.length) return names;
  const rows = await getDb().select({ id: admins.id, name: admins.name }).from(admins).where(inArray(admins.id, unique));
  for (const row of rows) names.set(row.id, row.name);
  return names;
}

function toCustomerRepair(row: RepairRecord, technicianName: string | null, history: CustomerRepairHistory[]): CustomerRepair {
  return {
    repairNumber: row.repairNumber,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
    completedAt: row.completedAt,
    customerName: row.customerName,
    deviceType: row.deviceType,
    brand: row.brand,
    model: row.model,
    serialNumber: row.serialNumber,
    serviceType: row.serviceType,
    issueDescription: row.issueDescription,
    urgency: row.urgency,
    preferredDate: row.preferredDate,
    status: row.status,
    estimatedCostCents: row.estimatedCostCents,
    finalCostCents: row.finalCostCents,
    customerNote: row.customerNote,
    shippingAddress: row.shippingAddress,
    hasPhoto: Boolean(row.photoPath),
    technicianName,
    history,
  };
}

async function customerHistory(repairId: string) {
  const rows = await getDb()
    .select({
      status: repairStatusHistory.status,
      note: repairStatusHistory.customerVisibleNote,
      createdAt: repairStatusHistory.createdAt,
    })
    .from(repairStatusHistory)
    .where(eq(repairStatusHistory.repairId, repairId))
    .orderBy(asc(repairStatusHistory.createdAt));
  const visible: CustomerRepairHistory[] = [];
  let previous = "";
  for (const row of rows) {
    if (!isRepairStatus(row.status)) continue;
    if (!row.note && row.status === previous) continue;
    visible.push({ status: row.status, note: row.note, createdAt: row.createdAt });
    previous = row.status;
  }
  return visible;
}

async function repairByNumber(repairNumber: string) {
  if (!isRepairNumber(repairNumber)) return null;
  const [row] = await getDb().select().from(repairBookings).where(eq(repairBookings.repairNumber, repairNumber)).limit(1);
  return row ?? null;
}

export async function listCustomerRepairs(customerId: string) {
  return getDb()
    .select({
      repairNumber: repairBookings.repairNumber,
      createdAt: repairBookings.createdAt,
      deviceType: repairBookings.deviceType,
      model: repairBookings.model,
      serviceType: repairBookings.serviceType,
      status: repairBookings.status,
    })
    .from(repairBookings)
    .where(eq(repairBookings.customerId, customerId))
    .orderBy(desc(repairBookings.createdAt));
}

export async function getCustomerRepair(customerId: string, repairNumber: string) {
  const row = await repairByNumber(repairNumber);
  if (!row || row.customerId !== customerId) return null;
  const names = await technicianNames(row.assignedAdminId ? [row.assignedAdminId] : []);
  return toCustomerRepair(row, row.assignedAdminId ? names.get(row.assignedAdminId) ?? null : null, await customerHistory(row.id));
}

export async function getRepairTrackingStatus(repairNumber: string) {
  const row = await repairByNumber(repairNumber);
  if (!row) return null;
  const history = await getDb()
    .select({ status: repairStatusHistory.status, createdAt: repairStatusHistory.createdAt })
    .from(repairStatusHistory).where(eq(repairStatusHistory.repairId, row.id))
    .orderBy(asc(repairStatusHistory.createdAt));
  return { trackingId: row.repairNumber, status: row.status, createdAt: row.createdAt, updatedAt: row.updatedAt,
    totalCents: row.finalCostCents ?? row.estimatedCostCents, priceIsEstimate: row.finalCostCents == null,
    device: [row.deviceType, row.brand, row.model].filter(Boolean).join(' · '), service: row.serviceType,
    history: history.filter(entry => isRepairStatus(entry.status)) };
}

export async function getAccessibleRepair(repairNumber: string) {
  const row = await repairByNumber(repairNumber);
  if (!row) return null;
  const customer = await getCurrentCustomer();
  const allowed = (customer && row.customerId === customer.id) || (await hasRepairAccessGrant(row.id));
  if (!allowed) return null;
  const names = await technicianNames(row.assignedAdminId ? [row.assignedAdminId] : []);
  return toCustomerRepair(row, row.assignedAdminId ? names.get(row.assignedAdminId) ?? null : null, await customerHistory(row.id));
}

export async function decideRepair(repairNumber: string, decision: string) {
  if (decision !== "approve" && decision !== "decline") throw new RepairError("decision-unavailable");
  const row = await repairByNumber(repairNumber);
  if (!row) throw new RepairError("decision-unavailable");
  const customer = await getCurrentCustomer();
  const allowed = (customer && row.customerId === customer.id) || (await hasRepairAccessGrant(row.id));
  if (!allowed || row.status !== "awaiting-approval") throw new RepairError("decision-unavailable");
  if (decision === "approve" && (!row.estimatedCostCents || row.estimatedCostCents < 1)) throw new RepairError("estimate-required");
  const status: RepairStatus = decision === "approve" ? "repairing" : "cancelled";
  const note = decision === "approve" ? "You approved the repair estimate." : "You declined the repair estimate.";
  const now = new Date().toISOString();
  await getDb().transaction(async (tx) => {
    const updated = await tx
      .update(repairBookings)
      .set({ status, updatedAt: now })
      .where(and(eq(repairBookings.id, row.id), eq(repairBookings.status, "awaiting-approval")));
    if (affectedRows(updated) !== 1) throw new RepairError("decision-unavailable");
    await tx.insert(repairStatusHistory).values({
      id: crypto.randomUUID(),
      repairId: row.id,
      status,
      customerVisibleNote: note,
      createdAt: now,
    });
  });
  await queueRepairStatusNotice({
    repairNumber: row.repairNumber,
    status,
    customerEmail: row.customerEmail,
    customerVisibleNote: note,
  });
  return row.customerId ? `/account/repairs/${row.repairNumber}` : `/repairs/${row.repairNumber}`;
}

export async function saveRepairReturnOption(repairNumber: string, form: FormData) {
  const row = await repairByNumber(repairNumber);
  if (!row) throw new RepairError("unavailable");
  const customer = await getCurrentCustomer();
  const allowed = (customer && row.customerId === customer.id) || (await hasRepairAccessGrant(row.id));
  if (!allowed) throw new RepairError("unavailable");
  const choice = String(form.get("returnOption") ?? "");
  let shipping: string | null = null;
  if (choice === "pickup") shipping = STORE_PICKUP_RETURN;
  else if (choice === "shipping") shipping = shippingAddress(form) ?? row.shippingAddress;
  else if (choice !== "") throw new RepairError("invalid");
  if (choice === "shipping" && (!shipping || shipping === STORE_PICKUP_RETURN)) throw new RepairError("invalid");
  await getDb().update(repairBookings).set({ shippingAddress: shipping, updatedAt: new Date().toISOString() }).where(eq(repairBookings.id, row.id));
  return row.customerId ? `/account/repairs/${row.repairNumber}` : `/repairs/${row.repairNumber}`;
}

export async function listAdminRepairs(
  query: string,
  status: string,
  assignee: string,
  device: string,
  options: { startIso?: string | null; endIso?: string | null; source?: string } = {},
): Promise<AdminRepairListRow[]> {
  const conditions = [];
  if (query) {
    const pattern = likePattern(query);
    conditions.push(sql`(
      ${likeColumn(repairBookings.repairNumber, pattern)}
      OR ${likeColumn(repairBookings.customerName, pattern)}
      OR ${likeColumn(repairBookings.customerEmail, pattern)}
      OR ${likeColumn(repairBookings.customerPhone, pattern)}
      OR ${likeColumn(repairBookings.model, pattern)}
      OR ${likeColumn(repairBookings.brand, pattern)}
      OR ${likeColumn(repairBookings.serviceType, pattern)}
      OR ${likeColumn(repairBookings.deviceType, pattern)}
      OR ${likeColumn(repairBookings.serialNumber, pattern)}
      OR ${likeColumn(repairBookings.issueDescription, pattern)}
      OR ${likeColumn(repairBookings.customerNote, pattern)}
      OR ${likeColumn(repairBookings.internalNote, pattern)}
      OR EXISTS (
        SELECT 1 FROM ${admins}
        WHERE ${admins.id} = ${repairBookings.assignedAdminId}
          AND ${likeColumn(admins.name, pattern)}
      )
    )`);
  }
  if (isRepairStatus(status)) conditions.push(eq(repairBookings.status, status));
  if (assignee === "unassigned") conditions.push(sql`${repairBookings.assignedAdminId} IS NULL`);
  else if (/^[A-Za-z0-9-]{36}$/.test(assignee)) conditions.push(eq(repairBookings.assignedAdminId, assignee));
  if (deviceOf(device)) conditions.push(eq(repairBookings.deviceType, device));
  if (options.source === "walk-in" || options.source === "online") {
    conditions.push(eq(repairBookings.source, options.source));
  }
  if (options.startIso) conditions.push(sql`${repairBookings.createdAt} >= ${options.startIso}`);
  if (options.endIso) conditions.push(sql`${repairBookings.createdAt} < ${options.endIso}`);

  const rows = await getDb()
    .select({
      id: repairBookings.id,
      repairNumber: repairBookings.repairNumber,
      createdAt: repairBookings.createdAt,
      customerName: repairBookings.customerName,
      customerEmail: repairBookings.customerEmail,
      customerPhone: repairBookings.customerPhone,
      deviceType: repairBookings.deviceType,
      brand: repairBookings.brand,
      model: repairBookings.model,
      serviceType: repairBookings.serviceType,
      status: repairBookings.status,
      estimatedCostCents: repairBookings.estimatedCostCents,
      source: repairBookings.source,
      assignedAdminId: repairBookings.assignedAdminId,
    })
    .from(repairBookings)
    .where(conditions.length ? and(...conditions) : undefined)
    .orderBy(desc(repairBookings.createdAt))
    .limit(200);
  const names = await technicianNames(rows.map((row) => row.assignedAdminId ?? ""));
  return rows.map((row) => ({
    id: row.id,
    repairNumber: row.repairNumber,
    createdAt: row.createdAt,
    customerName: row.customerName,
    customerEmail: row.customerEmail,
    customerPhone: row.customerPhone,
    deviceType: row.deviceType,
    brand: row.brand,
    model: row.model,
    serviceType: row.serviceType,
    status: row.status,
    estimatedCostCents: row.estimatedCostCents,
    source: row.source,
    assignedName: row.assignedAdminId ? names.get(row.assignedAdminId) ?? null : null,
  }));
}

export async function listAssignableRepairStaff() {
  return getDb()
    .select({ id: admins.id, name: admins.name, role: admins.role })
    .from(admins)
    .where(and(eq(admins.active, true), inArray(admins.role, ["admin", "staff"])))
    .orderBy(asc(admins.name));
}

export async function getAdminRepair(id: string) {
  if (!/^[A-Za-z0-9-]{36}$/.test(id)) return null;
  const [repair] = await getDb().select().from(repairBookings).where(eq(repairBookings.id, id)).limit(1);
  if (!repair) return null;
  const [history, payments] = await Promise.all([
    getDb()
      .select({
        id: repairStatusHistory.id,
        status: repairStatusHistory.status,
        customerVisibleNote: repairStatusHistory.customerVisibleNote,
        internalNote: repairStatusHistory.internalNote,
        createdAt: repairStatusHistory.createdAt,
        adminId: repairStatusHistory.adminId,
      })
      .from(repairStatusHistory)
      .where(eq(repairStatusHistory.repairId, repair.id))
      .orderBy(desc(repairStatusHistory.createdAt)),
    getDb()
      .select({
        id: repairPayments.id,
        method: repairPayments.method,
        amountCents: repairPayments.amountCents,
        note: repairPayments.note,
        createdAt: repairPayments.createdAt,
      })
      .from(repairPayments)
      .where(eq(repairPayments.repairId, repair.id))
      .orderBy(asc(repairPayments.createdAt)),
  ]);
  const names = await technicianNames([repair.assignedAdminId ?? "", ...history.map((row) => row.adminId ?? "")]);
  return {
    repair,
    payments,
    technicianName: repair.assignedAdminId ? names.get(repair.assignedAdminId) ?? null : null,
    history: history.map((row) => ({
      ...row,
      adminName: row.adminId ? names.get(row.adminId) ?? null : null,
    })),
  };
}

function repairPaymentMode(value: string): "cash" | "card" | "etransfer" | "split" | null {
  if (!value) return null;
  if (value === "cash" || value === "card" || value === "etransfer" || value === "split") return value;
  throw new RepairError("invalid-payment");
}

function repairPaymentRows(form: FormData, finalCostCents: number | null, paymentNote: string | null) {
  if (!form.has("paymentMode")) return null;
  const mode = repairPaymentMode(cleanText(form.get("paymentMode"), 20));
  if (!mode) return { mode: null, note: paymentNote, rows: [] as { method: "cash" | "card" | "etransfer"; amountCents: number }[] };
  if (finalCostCents == null || finalCostCents < 1) throw new RepairError("payment-requires-final");
  if (mode !== "split") {
    return { mode, note: paymentNote, rows: [{ method: mode, amountCents: finalCostCents }] };
  }
  const cash = repairAmountOrZero(form.get("paymentCash"));
  const card = repairAmountOrZero(form.get("paymentCard"));
  const etransfer = repairAmountOrZero(form.get("paymentEtransfer"));
  const rows = (
    [
      { method: "cash" as const, amountCents: cash },
      { method: "card" as const, amountCents: card },
      { method: "etransfer" as const, amountCents: etransfer },
    ] as const
  ).filter((row) => row.amountCents > 0);
  if (rows.length < 2) throw new RepairError("invalid-payment");
  const total = rows.reduce((sum, row) => sum + row.amountCents, 0);
  if (total !== finalCostCents) throw new RepairError("invalid-payment");
  return { mode, note: paymentNote, rows: [...rows] };
}

function repairAmountOrZero(raw: FormDataEntryValue | null) {
  const value = cleanText(raw, 20);
  if (!value) return 0;
  const cents = repairCents(value);
  if (cents == null || cents < 0) throw new RepairError("invalid-payment");
  return cents;
}

async function activeAssignee(id: string) {
  if (!id) return null;
  if (!/^[A-Za-z0-9-]{36}$/.test(id)) throw new RepairError("invalid-assignee");
  const [member] = await getDb()
    .select({ id: admins.id, active: admins.active, role: admins.role })
    .from(admins)
    .where(eq(admins.id, id))
    .limit(1);
  if (!member || !member.active || (member.role !== "admin" && member.role !== "staff")) throw new RepairError("invalid-assignee");
  return member.id;
}

export async function updateAdminRepair(form: FormData, actor: AdminSessionUser) {
  const id = cleanText(form.get("repairId"), 80);
  const current = await getAdminRepair(id);
  if (!current) throw new RepairError("not-found");
  if (!canUpdateRepair(actor.role, actor.id, current.repair.assignedAdminId)) throw new RepairError("forbidden");
  const status = cleanText(form.get("status"), 40);
  if (!isRepairStatus(status)) throw new RepairError("invalid-status");
  const customerVisibleNote = cleanText(form.get("customerVisibleNote"), 500) || null;
  const internalNote = cleanText(form.get("internalNote"), 500) || null;
  const manages = canAssignRepairs(actor.role);
  const assignedAdminId = manages ? await activeAssignee(cleanText(form.get("assignedAdminId"), 80)) : current.repair.assignedAdminId;
  const enteredEstimate = manages ? repairCents(cleanText(form.get("estimatedCost"), 20)) : current.repair.estimatedCostCents;
  const estimatedCostCents = manages && enteredEstimate != null ? roundToCents(enteredEstimate) : enteredEstimate;
  // Repair cost + tax option (new repairs). Card payments already include tax, so they are always treated as tax included.
  let costFields: {
    repairCostCents: number | null;
    taxMode: RepairTaxMode | null;
    taxRateBps: number | null;
    subtotalCents: number | null;
    taxCents: number | null;
  } | null = null;
  let finalCostCents = current.repair.finalCostCents;
  if (manages && form.has("repairCost")) {
    const entered = repairCents(cleanText(form.get("repairCost"), 20));
    if (entered == null) {
      costFields = { repairCostCents: null, taxMode: null, taxRateBps: null, subtotalCents: null, taxCents: null };
      finalCostCents = null;
    } else {
      const chosen = cleanText(form.get("taxMode"), 10);
      const paymentMode = cleanText(form.get("paymentMode"), 20);
      const taxMode: RepairTaxMode = paymentMode === "card" ? "included" : isRepairTaxMode(chosen) ? chosen : "add";
      const cost = roundToCents(entered);
      const unchanged = current.repair.taxMode === taxMode && current.repair.repairCostCents === cost && current.repair.taxRateBps != null;
      const rateBps = unchanged ? (current.repair.taxRateBps as number) : await defaultTaxRate();
      const result = calculateRepairTax(cost, taxMode, rateBps);
      costFields = { repairCostCents: cost, taxMode, taxRateBps: rateBps, subtotalCents: result.subtotalCents, taxCents: result.taxCents };
      finalCostCents = result.finalCents;
    }
  } else if (manages) {
    finalCostCents = repairCents(cleanText(form.get("finalCost"), 20));
  }
  let paidDate = current.repair.paidDate;
  if (manages && form.has("paidDate")) {
    const raw = cleanText(form.get("paidDate"), 10);
    if (!raw) paidDate = null;
    else if (!replaceTorontoDate(current.repair.createdAt, raw) || raw > localDate()) throw new RepairError("invalid-paid-date");
    else paidDate = raw;
  }
  const paymentNote = manages && form.has("paymentNote") ? cleanText(form.get("paymentNote"), 500) || null : current.repair.paymentNote;
  const paymentPlan = manages ? repairPaymentRows(form, finalCostCents, paymentNote) : null;
  // The payment date field is pre-filled with today. Without a recorded payment, keep a repair that had
  // no payment date unset, so saving other fields does not move its revenue date in Stats.
  if (!current.repair.paidDate && paymentPlan && paymentPlan.rows.length === 0) paidDate = null;
  const editingCustomer = form.has("name");
  const customerName = editingCustomer ? cleanText(form.get("name"), 150) : current.repair.customerName;
  const customerEmail = editingCustomer ? cleanText(form.get("email"), 150).toLowerCase() : current.repair.customerEmail;
  const customerPhone = editingCustomer ? normalizeCanadianPhone(form.get("phone")) ?? "" : current.repair.customerPhone;
  if (editingCustomer) {
    if (customerName.length < 2) throw new RepairError("invalid-name");
    if (!customerPhone) throw new RepairError("invalid-phone");
    if (customerEmail && !EMAIL_PATTERN.test(customerEmail)) throw new RepairError("invalid-email");
  }
  const editingDetails = form.has("device");
  const device = editingDetails ? deviceOf(cleanText(form.get("device"), 40)) : null;
  const brand = editingDetails ? cleanText(form.get("brand"), 40) : current.repair.brand;
  const model = editingDetails ? cleanText(form.get("model"), 100) : current.repair.model;
  const selectedService = editingDetails
    ? servicesFromForm(form, splitServices(current.repair.serviceType))
    : current.repair.serviceType;
  const issue = editingDetails ? cleanText(form.get("issue"), 500) : current.repair.issueDescription;
  const serialNumber = editingDetails ? cleanText(form.get("serial"), 120) || null : current.repair.serialNumber;
  const customerNote = editingDetails ? cleanText(form.get("customerNote"), 500) || null : current.repair.customerNote;
  if (editingDetails) {
    const brandAllowed = Boolean(device && (brandsByDevice[device].includes(brand) || (device === current.repair.deviceType && brand === current.repair.brand)));
    if (!device || !brandAllowed || model.length < 1 || !selectedService || issue.length < 10) throw new RepairError("invalid");
  }
  const service = selectedService ?? current.repair.serviceType;
  let createdAt = current.repair.createdAt;
  if (canEditOrderDetails(actor.role) && form.has("orderDate")) {
    const next = replaceTorontoDate(current.repair.createdAt, cleanText(form.get("orderDate"), 10));
    if (!next) throw new RepairError("invalid-date");
    createdAt = next;
  }
  const now = new Date().toISOString();
  let statusChanged = false;
  let addedCustomerNote = false;
  await getDb().transaction(async (tx) => {
    await tx.execute(sql`SELECT id FROM repair_bookings WHERE id = ${current.repair.id} FOR UPDATE`);
    const [locked] = await tx.select().from(repairBookings).where(eq(repairBookings.id, current.repair.id)).limit(1);
    if (!locked || !isRepairStatus(locked.status)) throw new RepairError("not-found");
    if (!canUpdateRepair(actor.role, actor.id, locked.assignedAdminId)) throw new RepairError("forbidden");
    statusChanged = status !== locked.status;
    if (statusChanged && !canAssignRepairs(actor.role) && !canTransitionRepair(locked.status, status)) throw new RepairError("invalid-status");
    if (status === "awaiting-approval" && (!estimatedCostCents || estimatedCostCents < 1)) throw new RepairError("estimate-required");
    const completedAt = status === "completed" ? locked.completedAt ?? now : null;
    const updated = await tx
      .update(repairBookings)
      .set({
        status,
        assignedAdminId,
        estimatedCostCents,
        finalCostCents,
        ...(costFields ?? {}),
        paidDate,
        paymentMode: paymentPlan ? paymentPlan.mode : locked.paymentMode,
        paymentNote: paymentPlan ? paymentPlan.note : locked.paymentNote,
        customerName,
        customerEmail,
        customerPhone,
        deviceType: editingDetails && device ? device : locked.deviceType,
        brand,
        model,
        serialNumber,
        serviceType: service,
        issueDescription: issue,
        customerNote,
        internalNote,
        createdAt,
        updatedAt: now,
        completedAt,
      })
      .where(and(eq(repairBookings.id, locked.id), eq(repairBookings.status, locked.status)));
    if (affectedRows(updated) !== 1) throw new RepairError("invalid-status");
    let paymentEvent: string | null = null;
    if (paymentPlan) {
      const methodLabel = { cash: "Cash", card: "Card", etransfer: "E-transfer" } as const;
      const describe = (rows: { method: string; amountCents: number }[]) =>
        rows.map((row) => `${methodLabel[row.method as keyof typeof methodLabel] ?? row.method} ${formatCents(row.amountCents)}`).join(" + ");
      const before = await tx
        .select({ method: repairPayments.method, amountCents: repairPayments.amountCents })
        .from(repairPayments)
        .where(eq(repairPayments.repairId, locked.id))
        .orderBy(asc(repairPayments.method));
      const after = [...paymentPlan.rows].sort((a, b) => a.method.localeCompare(b.method));
      const beforeText = describe(before);
      const afterText = describe(after);
      const paidDateChanged = (locked.paidDate ?? null) !== (paidDate ?? null);
      if (afterText !== beforeText || paidDateChanged) {
        if (afterText) {
          paymentEvent = `Payment recorded: ${afterText}${paidDate ? ` (payment date ${paidDate})` : ""}`;
          if (beforeText && beforeText !== afterText) paymentEvent += `. Previously: ${beforeText}`;
        } else if (beforeText) {
          paymentEvent = `Payment removed. Previously: ${beforeText}`;
        } else if (paidDateChanged) {
          paymentEvent = paidDate ? `Payment date set to ${paidDate}` : "Payment date cleared";
        }
      }
      await tx.delete(repairPayments).where(eq(repairPayments.repairId, locked.id));
      if (paymentPlan.rows.length) {
        await tx.insert(repairPayments).values(
          paymentPlan.rows.map((row) => ({
            id: crypto.randomUUID(),
            repairId: locked.id,
            method: row.method,
            amountCents: row.amountCents,
            note: paymentPlan.note,
            createdAt: (paidDate && replaceTorontoDate(now, paidDate)) || completedAt || now,
          })),
        );
      }
    }
    if (paymentEvent) {
      await tx.insert(repairStatusHistory).values({
        id: crypto.randomUUID(),
        repairId: locked.id,
        adminId: actor.id,
        status,
        customerVisibleNote: null,
        internalNote: paymentEvent,
        createdAt: now,
      });
    }
    addedCustomerNote = Boolean(customerVisibleNote);
    const noteChanged = Boolean(internalNote && internalNote !== locked.internalNote);
    if (statusChanged || addedCustomerNote || noteChanged) {
      await tx.insert(repairStatusHistory).values({
        id: crypto.randomUUID(),
        repairId: locked.id,
        adminId: actor.id,
        status,
        customerVisibleNote: statusChanged || addedCustomerNote ? customerVisibleNote : null,
        internalNote,
        createdAt: now,
      });
    }
  });
  if (statusChanged || addedCustomerNote) {
    await queueRepairStatusNotice({
      repairNumber: current.repair.repairNumber,
      status,
      customerEmail,
      customerVisibleNote,
    });
  }
  return "/admin/repairs";
}

/** Permanently delete a repair booking. Admin/owner only. */
export async function deleteAdminRepair(repairId: string, actor: AdminSessionUser) {
  if (!canEditOrderDetails(actor.role)) throw new RepairError("forbidden");
  const current = await getAdminRepair(repairId);
  if (!current) throw new RepairError("not-found");
  await getDb().transaction(async (tx) => {
    await tx.delete(repairPayments).where(eq(repairPayments.repairId, current.repair.id));
    await tx.delete(repairStatusHistory).where(eq(repairStatusHistory.repairId, current.repair.id));
    const deleted = await tx.delete(repairBookings).where(eq(repairBookings.id, current.repair.id));
    if (affectedRows(deleted) !== 1) throw new RepairError("not-found");
  });
  return "/admin/repairs";
}

export async function repairDashboardCounts() {
  const [row] = await getDb()
    .select({
      requests: sql<number>`coalesce(sum(case when ${repairBookings.status} in (${sql.join(repairRequestStatuses.map((status) => sql`${status}`), sql`, `)}) then 1 else 0 end), 0)`,
      active: sql<number>`coalesce(sum(case when ${repairBookings.status} in (${sql.join(activeRepairStatuses.map((status) => sql`${status}`), sql`, `)}) then 1 else 0 end), 0)`,
    })
    .from(repairBookings);
  return {
    repairRequests: Number(row?.requests ?? 0),
    activeRepairs: Number(row?.active ?? 0),
  };
}

export async function recentRepairBookings() {
  const rows = await getDb()
    .select({
      id: repairBookings.id,
      repairNumber: repairBookings.repairNumber,
      customerName: repairBookings.customerName,
      status: repairBookings.status,
    })
    .from(repairBookings)
    .orderBy(desc(repairBookings.createdAt))
    .limit(5);
  return rows;
}

export async function readableRepairPhoto(repairNumber: string) {
  const row = await repairByNumber(repairNumber);
  if (!row?.photoPath) return null;
  const admin = await getCurrentAdmin();
  const customer = await getCurrentCustomer();
  const allowed = Boolean(admin && adminCan(admin.role, "repairs")) || (customer && row.customerId === customer.id) || (await hasRepairAccessGrant(row.id));
  if (!allowed) return null;
  const extension = row.photoPath.slice(row.photoPath.lastIndexOf(".") + 1);
  const contentType = repairPhotoContentType(extension);
  const bytes = await readRepairPhoto(row.photoPath);
  if (!contentType || !bytes) return null;
  return { bytes, contentType };
}

function repairCents(value: string) {
  try {
    return optionalCents(value, "invalid-cost", "/admin/repairs");
  } catch {
    throw new RepairError("invalid-cost");
  }
}
