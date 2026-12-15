import { cookies } from "next/headers";
import { and, desc, eq, gt, inArray, ne, sql } from "drizzle-orm";
import { getDb } from "@/db";
import { affectedRows } from "@/db/result";
import { etransferSubmissions, orderAccessGrants, orders, orderStatusHistory } from "@/db/schema";
import { createSessionToken, hashSessionToken, SESSION_MAX_AGE_SECONDS, sessionCookieBase, sessionExpiresAt } from "@/lib/server/session";
import { getCurrentCustomer } from "@/lib/server/customer-auth";
import { OrderError } from "@/lib/server/orders/errors";
import { collectEtransferSubmission, type PreparedEtransfer } from "@/lib/server/payments/etransfer-upload";
import { removeEtransferProof, saveEtransferProof } from "@/lib/server/payments/proof-storage";
import type { NextResponse } from "next/server";

export const ORDER_ACCESS_COOKIE = "order_access";

export type EtransferProof = {
  id: string;
  orderId: string;
  senderName: string;
  senderEmail: string | null;
  amountCents: number;
  referenceNumber: string;
  transferDate: string;
  proofFilePath: string;
  customerNote: string | null;
  reviewStatus: "submitted" | "approved" | "rejected";
  submittedAt: string;
  reviewedAt: string | null;
  reviewNote: string | null;
};

function clean(value: unknown, max: number) {
  return String(value ?? "").replace(/\s+/g, " ").trim().slice(0, max);
}

function orderNumberOf(value: string) {
  return /^TT-\d{4}-\d{6}$/.test(value);
}

async function orderByNumber(orderNumber: string) {
  if (!orderNumberOf(orderNumber)) return null;
  const [order] = await getDb()
    .select({
      id: orders.id,
      orderNumber: orders.orderNumber,
      customerId: orders.customerId,
      paymentMethod: orders.paymentMethod,
      paymentStatus: orders.paymentStatus,
      fulfillmentStatus: orders.fulfillmentStatus,
      totalCents: orders.totalCents,
      paymentCurrency: orders.paymentCurrency,
    })
    .from(orders)
    .where(eq(orders.orderNumber, orderNumber))
    .limit(1);
  return order ?? null;
}

export async function grantOrderAccess(orderNumber: string) {
  const order = await orderByNumber(orderNumber);
  if (!order) return null;
  const token = createSessionToken();
  await getDb().insert(orderAccessGrants).values({
    id: crypto.randomUUID(),
    orderId: order.id,
    tokenHash: await hashSessionToken(token),
    expiresAt: sessionExpiresAt(),
  });
  return token;
}

export function rememberOrderAccess(response: NextResponse, existingValue: string, token: string) {
  const tokens = existingValue.split(".").filter((part) => /^[A-Za-z0-9_-]{20,200}$/.test(part));
  tokens.push(token);
  response.cookies.set(ORDER_ACCESS_COOKIE, tokens.slice(-8).join("."), {
    ...sessionCookieBase(),
    maxAge: SESSION_MAX_AGE_SECONDS,
  });
}

async function accessTokens() {
  const jar = await cookies();
  return (jar.get(ORDER_ACCESS_COOKIE)?.value ?? "").split(".").filter((part) => /^[A-Za-z0-9_-]{20,200}$/.test(part)).slice(-8);
}

export async function canAccessOrder(orderId: string) {
  const customer = await getCurrentCustomer();
  if (customer) {
    const [owned] = await getDb().select({ id: orders.id }).from(orders).where(and(eq(orders.id, orderId), eq(orders.customerId, customer.id))).limit(1);
    // A signed-in customer must own the order; a different account cannot
    // inherit access from guest cookies left in the same browser.
    return Boolean(owned);
  }
  const tokens = await accessTokens();
  if (!tokens.length) return false;
  const hashes = await Promise.all(tokens.map((token) => hashSessionToken(token)));
  const [grant] = await getDb()
    .select({ id: orderAccessGrants.id })
    .from(orderAccessGrants)
    .where(and(eq(orderAccessGrants.orderId, orderId), inArray(orderAccessGrants.tokenHash, hashes), gt(orderAccessGrants.expiresAt, new Date().toISOString())))
    .limit(1);
  return Boolean(grant);
}

export async function viewerEtransferProof(orderNumber: string) {
  const order = await orderByNumber(orderNumber);
  if (!order || order.paymentMethod !== "etransfer") return null;
  const accessible = await canAccessOrder(order.id);
  if (!accessible) return { accessible: false as const, proof: null };
  return { accessible: true as const, proof: await latestEtransferProof(order.id) };
}

export async function latestEtransferProof(orderId: string): Promise<EtransferProof | null> {
  const [row] = await getDb()
    .select({
      id: etransferSubmissions.id,
      orderId: etransferSubmissions.orderId,
      senderName: etransferSubmissions.senderName,
      senderEmail: etransferSubmissions.senderEmail,
      amountCents: etransferSubmissions.amountCents,
      referenceNumber: etransferSubmissions.referenceNumber,
      transferDate: etransferSubmissions.transferDate,
      proofFilePath: etransferSubmissions.proofFilePath,
      customerNote: etransferSubmissions.customerNote,
      reviewStatus: etransferSubmissions.reviewStatus,
      submittedAt: etransferSubmissions.submittedAt,
      reviewedAt: etransferSubmissions.reviewedAt,
      reviewNote: etransferSubmissions.reviewNote,
    })
    .from(etransferSubmissions)
    .where(eq(etransferSubmissions.orderId, orderId))
    .orderBy(desc(etransferSubmissions.submittedAt))
    .limit(1);
  return row ?? null;
}

export function proofCustomerLabel(status: EtransferProof["reviewStatus"] | null) {
  if (status === "submitted") return "Pending Review";
  if (status === "approved") return "Paid";
  if (status === "rejected") return "Rejected";
  return "Not submitted";
}

export function etransferAmountMatchLabel(amountCents: number, totalCents: number) {
  return amountCents === totalCents ? "Amount matches order total" : "Amount does not match order total";
}

export async function proofLabelsForOrders(orderIds: string[]) {
  const labels = new Map<string, { status: EtransferProof["reviewStatus"]; reviewNote: string | null }>();
  if (!orderIds.length) return labels;
  const rows = await getDb()
    .select({
      orderId: etransferSubmissions.orderId,
      reviewStatus: etransferSubmissions.reviewStatus,
      reviewNote: etransferSubmissions.reviewNote,
      submittedAt: etransferSubmissions.submittedAt,
    })
    .from(etransferSubmissions)
    .where(inArray(etransferSubmissions.orderId, orderIds))
    .orderBy(desc(etransferSubmissions.submittedAt));
  for (const row of rows) {
    if (!labels.has(row.orderId)) labels.set(row.orderId, { status: row.reviewStatus, reviewNote: row.reviewNote });
  }
  return labels;
}

export async function submitEtransferProof(orderNumber: string, formData: FormData, preStoredPath: string | null = null) {
  if (preStoredPath !== null) throw new OrderError("proof-unavailable");
  const order = await orderByNumber(orderNumber);
  if (!order || order.paymentMethod !== "etransfer") throw new OrderError("proof-unavailable");
  if (!(await canAccessOrder(order.id))) throw new OrderError("proof-unavailable");
  if (order.paymentStatus === "paid") throw new OrderError("proof-closed");
  const current = await latestEtransferProof(order.id);
  if (current?.reviewStatus === "submitted") throw new OrderError("proof-pending");
  if (current?.reviewStatus === "approved") throw new OrderError("proof-closed");

  const prepared = await collectEtransferSubmission(formData, order.totalCents, undefined, "proof");
  await insertEtransferSubmission(order.id, prepared);
  return { orderNumber: order.orderNumber };
}

export async function storeCheckoutEtransfer(orderNumber: string, prepared: PreparedEtransfer) {
  const order = await orderByNumber(orderNumber);
  if (!order || order.paymentMethod !== "etransfer") throw new OrderError("invalid-payment");
  if (prepared.amountCents !== order.totalCents) throw new OrderError("etransfer-amount", order.totalCents);
  if (await latestEtransferProof(order.id)) return;
  await insertEtransferSubmission(order.id, prepared);
}

async function insertEtransferSubmission(orderId: string, prepared: PreparedEtransfer) {
  const submissionId = crypto.randomUUID();
  const stored = await saveEtransferProof(orderId, submissionId, prepared.bytes, prepared.extension);
  if (!stored) throw new OrderError("proof-unavailable");
  try {
    await getDb().insert(etransferSubmissions).values({
      id: submissionId,
      orderId,
      senderName: prepared.senderName,
      senderEmail: prepared.senderEmail,
      amountCents: prepared.amountCents,
      referenceNumber: prepared.referenceNumber,
      transferDate: prepared.transferDate,
      proofFilePath: stored,
      customerNote: prepared.customerNote,
      reviewStatus: "submitted",
      submittedAt: new Date().toISOString(),
    });
  } catch (error) {
    await removeEtransferProof(stored);
    if (await latestEtransferProof(orderId)) return;
    throw error;
  }
}

export async function readableProof(orderNumber: string, asAdmin: boolean) {
  const order = await orderByNumber(orderNumber);
  if (!order) return null;
  if (!asAdmin && !(await canAccessOrder(order.id))) return null;
  const proof = await latestEtransferProof(order.id);
  if (!proof) return null;
  return proof;
}

export async function reviewEtransferProof(orderId: string, action: "approve" | "reject", adminId: string, reviewNote: string) {
  try {
    getDb();
  } catch {
    throw new OrderError("unavailable");
  }
  const [order] = await getDb()
    .select({
      id: orders.id,
      paymentMethod: orders.paymentMethod,
      paymentStatus: orders.paymentStatus,
      fulfillmentStatus: orders.fulfillmentStatus,
    })
    .from(orders)
    .where(eq(orders.id, orderId))
    .limit(1);
  if (!order || order.paymentMethod !== "etransfer") throw new OrderError("invalid-payment");
  const proof = await latestEtransferProof(order.id);
  if (!proof || proof.reviewStatus !== "submitted") throw new OrderError("proof-pending");
  const timestamp = new Date().toISOString();
  if (action === "reject") {
    const reason = clean(reviewNote, 500);
    if (reason.length < 3) throw new OrderError("proof-fields");
    await getDb().transaction(async (tx) => {
      const updated = await tx
        .update(etransferSubmissions)
        .set({ reviewStatus: "rejected", reviewedByAdminId: adminId, reviewedAt: timestamp, reviewNote: reason })
        .where(and(eq(etransferSubmissions.id, proof.id), eq(etransferSubmissions.reviewStatus, "submitted")));
      if (affectedRows(updated) !== 1) throw new OrderError("proof-pending");
      await tx.insert(orderStatusHistory).values({
        id: crypto.randomUUID(),
        orderId: order.id,
        adminId,
        status: order.fulfillmentStatus,
        note: `E-Transfer proof rejected: ${reason}`,
        createdAt: timestamp,
      });
    });
    return;
  }
  await getDb().transaction(async (tx) => {
    const [locked] = await tx
      .select({
        id: orders.id,
        paymentMethod: orders.paymentMethod,
        paymentStatus: orders.paymentStatus,
        fulfillmentStatus: orders.fulfillmentStatus,
      })
      .from(orders)
      .where(eq(orders.id, order.id))
      .limit(1)
      .for("update");
    if (!locked || locked.paymentMethod !== "etransfer" || locked.fulfillmentStatus === "cancelled" || locked.paymentStatus === "paid") {
      throw new OrderError("invalid-payment");
    }
    const updated = await tx
      .update(etransferSubmissions)
      .set({ reviewStatus: "approved", reviewedByAdminId: adminId, reviewedAt: timestamp, reviewNote: null })
      .where(and(eq(etransferSubmissions.id, proof.id), eq(etransferSubmissions.reviewStatus, "submitted")));
    if (affectedRows(updated) !== 1) throw new OrderError("proof-pending");
    const paid = await tx
      .update(orders)
      .set({
        paymentStatus: "paid",
        paymentPaidAt: sql`COALESCE(${orders.paymentPaidAt}, ${timestamp})`,
        updatedAt: timestamp,
      })
      .where(and(eq(orders.id, locked.id), eq(orders.paymentMethod, "etransfer"), ne(orders.fulfillmentStatus, "cancelled"), ne(orders.paymentStatus, "paid")));
    if (affectedRows(paid) !== 1) throw new OrderError("invalid-payment");
    await tx.insert(orderStatusHistory).values({
      id: crypto.randomUUID(),
      orderId: locked.id,
      adminId,
      status: locked.fulfillmentStatus,
      note: "E-Transfer payment approved",
      createdAt: timestamp,
    });
  });
}
