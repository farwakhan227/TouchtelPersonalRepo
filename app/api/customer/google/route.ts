import { safeCustomerPath } from "@/lib/customer/paths";
import { CustomerAuthError } from "@/lib/server/customers/errors";
import { beginGoogleSignIn, googleOauthCookies, oauthCookieOptions } from "@/lib/server/customers/google";
import { publicURL } from "@/lib/server/public-url";
import { NextResponse } from "next/server";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const next = safeCustomerPath(new URL(request.url).searchParams.get("next"));
  try {
    const start = await beginGoogleSignIn(request, next);
    const response = NextResponse.redirect(start.url, 302);
    const options = oauthCookieOptions();
    response.cookies.set(googleOauthCookies.state, start.state, options);
    response.cookies.set(googleOauthCookies.verifier, start.verifier, options);
    response.cookies.set(googleOauthCookies.next, start.nextPath, options);
    return response;
  } catch (error) {
    const code = error instanceof CustomerAuthError ? error.code : "google-unavailable";
    if (!(error instanceof CustomerAuthError)) console.error("Google sign-in could not start");
    return NextResponse.redirect(publicURL(`/login?error=${encodeURIComponent(code)}`, request), 303);
  }
}
