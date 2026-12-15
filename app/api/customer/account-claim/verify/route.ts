import { cookies } from "next/headers";
import { customerErrorMessage } from "@/lib/customer/messages";
import { CUSTOMER_SESSION_COOKIE, GUEST_SESSION_COOKIE, customerSessionCookieOptions } from "@/lib/server/customer-auth";
import {
  ACCOUNT_CLAIM_COOKIE,
  ACCOUNT_CLAIM_PREVIEW_COOKIE,
  accountClaimCookieOptions,
  readAccountClaimCookie,
  verifyAccountClaim,
} from "@/lib/server/customers/account-claim";
import { CUSTOMER_PASSWORD_PROOF_COOKIE, passwordProofCookieOptions } from "@/lib/server/customers/password-otp";
import { claimRateLimit, requestClientAddress } from "@/lib/server/admin/rate-limit";
import { getDb } from "@/db";
import { customerPasswordOtps } from "@/db/schema";
import { eq } from "drizzle-orm";
import { NextResponse } from "next/server";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  const jar = await cookies();
  const claim = readAccountClaimCookie(jar.get(ACCOUNT_CLAIM_COOKIE)?.value);
  if (!claim) return NextResponse.json({ error: "expired", message: customerErrorMessage("expired") }, { status: 400 });
  const [row] = await getDb()
    .select({ customerId: customerPasswordOtps.customerId })
    .from(customerPasswordOtps)
    .where(eq(customerPasswordOtps.id, claim.claimId))
    .limit(1);
  if (!row) return NextResponse.json({ error: "expired", message: customerErrorMessage("expired") }, { status: 400 });

  const allowed = await claimRateLimit("customer-password-verify", `${requestClientAddress(request)}|${row.customerId}`);
  if (!allowed) return NextResponse.json({ error: "limited", message: customerErrorMessage("limited") }, { status: 429 });

  try {
    const body = (await request.json()) as { code?: unknown };
    const result = await verifyAccountClaim(jar.get(ACCOUNT_CLAIM_COOKIE)?.value ?? "", String(body.code ?? ""));
    if (result.status !== "verified") {
      const code = result.status === "invalid" ? "invalid-code" : result.status;
      const status = result.status === "unavailable" ? 500 : 400;
      return NextResponse.json({ error: code, message: customerErrorMessage(code) }, { status });
    }
    const response = NextResponse.json({ ok: true });
    response.cookies.set(CUSTOMER_SESSION_COOKIE, result.sessionToken, customerSessionCookieOptions());
    response.cookies.set(GUEST_SESSION_COOKIE, "", customerSessionCookieOptions(0));
    response.cookies.set(CUSTOMER_PASSWORD_PROOF_COOKIE, result.proof, passwordProofCookieOptions());
    response.cookies.set(ACCOUNT_CLAIM_PREVIEW_COOKIE, "", { ...accountClaimCookieOptions(), maxAge: 0 });
    return response;
  } catch {
    console.error("Account code verification failed");
    return NextResponse.json({ error: "unavailable", message: customerErrorMessage("unavailable") }, { status: 500 });
  }
}
