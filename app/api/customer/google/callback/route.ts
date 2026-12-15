import { safeCustomerPath } from "@/lib/customer/paths";
import {
  CUSTOMER_SESSION_COOKIE,
  createCustomerSession,
  customerSessionCookieOptions,
} from "@/lib/server/customer-auth";
import { CustomerAuthError } from "@/lib/server/customers/errors";
import { clearOauthCookieOptions, completeGoogleSignIn, googleOauthCookies } from "@/lib/server/customers/google";
import { publicURL } from "@/lib/server/public-url";
import { cookies } from "next/headers";
import { NextResponse } from "next/server";

export const dynamic = "force-dynamic";

function finish(request: Request, path: string, token?: string) {
  const response = NextResponse.redirect(publicURL(path, request), 303);
  const expired = clearOauthCookieOptions();
  response.cookies.set(googleOauthCookies.state, "", expired);
  response.cookies.set(googleOauthCookies.verifier, "", expired);
  response.cookies.set(googleOauthCookies.next, "", expired);
  if (token) response.cookies.set(CUSTOMER_SESSION_COOKIE, token, customerSessionCookieOptions());
  return response;
}

export async function GET(request: Request) {
  const url = new URL(request.url);
  const jar = await cookies();
  const next = safeCustomerPath(jar.get(googleOauthCookies.next)?.value);
  if (url.searchParams.get("error")) return finish(request, "/login?error=google-denied");

  try {
    const customer = await completeGoogleSignIn(request, {
      code: url.searchParams.get("code") ?? "",
      state: url.searchParams.get("state") ?? "",
      expectedState: jar.get(googleOauthCookies.state)?.value ?? "",
      verifier: jar.get(googleOauthCookies.verifier)?.value ?? "",
    });
    const token = await createCustomerSession(customer.id);
    return finish(request, next, token);
  } catch (error) {
    const code = error instanceof CustomerAuthError ? error.code : "google-unavailable";
    if (!(error instanceof CustomerAuthError)) console.error("Google sign-in failed");
    return finish(request, `/login?error=${encodeURIComponent(code)}`);
  }
}
