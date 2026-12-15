import { customerErrorMessage } from "@/lib/customer/messages";
import { claimRateLimit, customerAccountKey, releaseRateLimit, requestClientAddress } from "@/lib/server/admin/rate-limit";
import {
  authenticateCustomer,
  CUSTOMER_SESSION_COOKIE,
  createCustomerSession,
  customerSessionCookieOptions,
} from "@/lib/server/customer-auth";
import { NextResponse } from "next/server";

export const dynamic = "force-dynamic";

function limited() {
  return NextResponse.json({ error: "limited", message: customerErrorMessage("limited") }, { status: 429 });
}

export async function POST(request: Request) {
  let email = "";
  let password = "";
  let accountClaim: string | null = null;
  let networkClaim: string | null = null;
  try {
    const contentType = request.headers.get("content-type") ?? "";
    if (contentType.includes("application/json")) {
      const body = (await request.json()) as { email?: unknown; password?: unknown };
      email = String(body.email ?? "");
      password = String(body.password ?? "");
    } else {
      const form = await request.formData();
      email = String(form.get("email") ?? "");
      password = String(form.get("password") ?? "");
    }
    const address = requestClientAddress(request);
    accountClaim = await claimRateLimit("customer-login", customerAccountKey(address, email));
    if (!accountClaim) return limited();
    networkClaim = await claimRateLimit("customer-login-ip", address);
    if (!networkClaim) {
      await releaseRateLimit(accountClaim);
      accountClaim = null;
      return limited();
    }
    const result = await authenticateCustomer(email, password);
    if (typeof result === "string") {
      return NextResponse.json({ error: result, message: customerErrorMessage(result) }, { status: 401 });
    }
    await releaseRateLimit(accountClaim);
    await releaseRateLimit(networkClaim);
    accountClaim = null;
    networkClaim = null;
    const token = await createCustomerSession(result.id);
    const response = NextResponse.json({ ok: true });
    response.cookies.set(CUSTOMER_SESSION_COOKIE, token, customerSessionCookieOptions());
    return response;
  } catch {
    if (accountClaim) await releaseRateLimit(accountClaim).catch(() => undefined);
    if (networkClaim) await releaseRateLimit(networkClaim).catch(() => undefined);
    console.error("Customer login failed");
    return NextResponse.json({ error: "unavailable", message: customerErrorMessage("unavailable") }, { status: 500 });
  }
}
