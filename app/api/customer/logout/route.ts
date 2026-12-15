import { GUEST_SESSION_COOKIE, CUSTOMER_SESSION_COOKIE, customerSessionCookieOptions, destroyCustomerSession } from "@/lib/server/customer-auth";
import { publicURL } from "@/lib/server/public-url";
import { NextResponse } from "next/server";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  try {
    await destroyCustomerSession();
  } catch (error) {
    console.error("Customer logout failed", error instanceof Error ? error.message : "unknown error");
  }
  const response = NextResponse.redirect(publicURL("/login", request), 303);
  response.cookies.set(CUSTOMER_SESSION_COOKIE, "", { ...customerSessionCookieOptions(), maxAge: 0 });
  response.cookies.set(GUEST_SESSION_COOKIE, "", customerSessionCookieOptions(0));
  return response;
}
