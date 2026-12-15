import { cookies } from "next/headers";
import { customerErrorMessage } from "@/lib/customer/messages";
import {
  ACCOUNT_CLAIM_COOKIE,
  ACCOUNT_CLAIM_PREVIEW_COOKIE,
  accountClaimCookieOptions,
  issueAccountClaimCode,
  readAccountClaimCookie,
} from "@/lib/server/customers/account-claim";
import { claimRateLimit, releaseRateLimit, requestClientAddress } from "@/lib/server/admin/rate-limit";
import { getDb } from "@/db";
import { customerPasswordOtps, customers } from "@/db/schema";
import { eq } from "drizzle-orm";
import { NextResponse } from "next/server";

export const dynamic = "force-dynamic";

const PENDING_CODE = "pending";

async function claimRow(claimId: string) {
  const [row] = await getDb()
    .select({
      id: customerPasswordOtps.id,
      customerId: customerPasswordOtps.customerId,
      codeHash: customerPasswordOtps.codeHash,
      expiresAt: customerPasswordOtps.expiresAt,
      verifiedAt: customerPasswordOtps.verifiedAt,
      usedAt: customerPasswordOtps.usedAt,
      email: customers.email,
      active: customers.active,
    })
    .from(customerPasswordOtps)
    .innerJoin(customers, eq(customers.id, customerPasswordOtps.customerId))
    .where(eq(customerPasswordOtps.id, claimId))
    .limit(1);
  return row ?? null;
}

export async function GET() {
  const jar = await cookies();
  const claim = readAccountClaimCookie(jar.get(ACCOUNT_CLAIM_COOKIE)?.value);
  if (!claim) return NextResponse.json({ status: "none" });
  const row = await claimRow(claim.claimId);
  if (!row?.active || row.usedAt || row.verifiedAt) return NextResponse.json({ status: "none" });
  if (row.codeHash === PENDING_CODE) {
    return NextResponse.json({ status: claim.kind === "existing" ? "existing" : "needs-code", email: row.email });
  }
  if (row.expiresAt <= new Date().toISOString()) return NextResponse.json({ status: "expired", email: row.email });
  const preview = jar.get(ACCOUNT_CLAIM_PREVIEW_COOKIE)?.value ?? "";
  return NextResponse.json({
    status: "code",
    email: row.email,
    previewCode: process.env.NODE_ENV === "production" || !/^\d{6}$/.test(preview) ? undefined : preview,
  });
}

export async function POST(request: Request) {
  const jar = await cookies();
  const claim = readAccountClaimCookie(jar.get(ACCOUNT_CLAIM_COOKIE)?.value);
  if (!claim) return NextResponse.json({ error: "expired", message: customerErrorMessage("expired") }, { status: 400 });
  const row = await claimRow(claim.claimId);
  if (!row?.active || row.usedAt || row.verifiedAt) {
    return NextResponse.json({ error: "expired", message: customerErrorMessage("expired") }, { status: 400 });
  }

  const address = requestClientAddress(request);
  const accountClaim = await claimRateLimit("customer-password-otp", row.customerId);
  if (!accountClaim) return NextResponse.json({ error: "limited", message: customerErrorMessage("limited") }, { status: 429 });
  const networkClaim = await claimRateLimit("customer-password-otp-ip", address);
  if (!networkClaim) {
    await releaseRateLimit(accountClaim);
    return NextResponse.json({ error: "limited", message: customerErrorMessage("limited") }, { status: 429 });
  }

  try {
    const result = await issueAccountClaimCode(row.id);
    if (result.status === "cooldown") {
      await releaseRateLimit(accountClaim);
      await releaseRateLimit(networkClaim);
      return NextResponse.json({ error: "cooldown", message: customerErrorMessage("cooldown") }, { status: 429 });
    }
    if (result.status === "expired") return NextResponse.json({ error: "expired", message: customerErrorMessage("expired") }, { status: 400 });
    if (result.status === "unavailable") return NextResponse.json({ error: "unavailable", message: customerErrorMessage("unavailable") }, { status: 500 });
    if (result.status === "not-configured" && !result.previewCode) {
      return NextResponse.json({ error: "not-configured", message: customerErrorMessage("not-configured") }, { status: 503 });
    }
    const response = NextResponse.json(
      result.status === "sent"
        ? { status: "code" }
        : { status: "code", previewCode: result.previewCode, message: "Email delivery is not configured, so no email was sent. Use this local code to test." },
    );
    response.cookies.set(ACCOUNT_CLAIM_PREVIEW_COOKIE, result.previewCode ?? "", {
      ...accountClaimCookieOptions(),
      maxAge: result.previewCode ? accountClaimCookieOptions().maxAge : 0,
    });
    return response;
  } catch {
    console.error("Account code request failed");
    return NextResponse.json({ error: "unavailable", message: customerErrorMessage("unavailable") }, { status: 500 });
  }
}
