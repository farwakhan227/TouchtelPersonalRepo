import { safeCustomerPath } from "@/lib/customer/paths";
import { CustomerAuthError } from "@/lib/server/customers/errors";
import { linkGoogleCustomer } from "@/lib/server/customers/profile";
import { markGoogleEmailVerified } from "@/lib/server/customers/verification";
import { publicUrl } from "@/lib/server/public-url";
import { sessionCookieBase } from "@/lib/server/session";

const STATE_COOKIE = "customer_oauth_state";
const VERIFIER_COOKIE = "customer_oauth_verifier";
const NEXT_COOKIE = "customer_oauth_next";
const OAUTH_MAX_AGE = 10 * 60;

type GoogleIdentity = { sub: string; email: string; name: string };

function googleCredentials() {
  const clientId = process.env.GOOGLE_CLIENT_ID?.trim() ?? "";
  const clientSecret = process.env.GOOGLE_CLIENT_SECRET?.trim() ?? "";
  if (!clientId || !clientSecret) return null;
  return { clientId, clientSecret };
}

function base64Url(bytes: Uint8Array) {
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replaceAll("+", "-").replaceAll("/", "_").replaceAll("=", "");
}

function base64UrlToBytes(value: string) {
  const normalized = value.replaceAll("-", "+").replaceAll("_", "/");
  const padded = normalized + "=".repeat((4 - (normalized.length % 4)) % 4);
  const binary = atob(padded);
  const bytes = new Uint8Array(binary.length);
  for (let index = 0; index < binary.length; index += 1) bytes[index] = binary.charCodeAt(index);
  return bytes;
}

export function oauthCookieOptions() {
  return { ...sessionCookieBase(), maxAge: OAUTH_MAX_AGE };
}

export function clearOauthCookieOptions() {
  return { ...sessionCookieBase(), maxAge: 0 };
}

export const googleOauthCookies = { state: STATE_COOKIE, verifier: VERIFIER_COOKIE, next: NEXT_COOKIE };

function googleRedirectUri(request: Request) {
  try {
    return publicUrl("/api/customer/google/callback", request);
  } catch {
    throw new CustomerAuthError("google-unavailable");
  }
}

export async function beginGoogleSignIn(request: Request, nextPath: string | null) {
  const credentials = googleCredentials();
  if (!credentials) throw new CustomerAuthError("google-unavailable");
  const state = base64Url(crypto.getRandomValues(new Uint8Array(24)));
  const verifier = base64Url(crypto.getRandomValues(new Uint8Array(32)));
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(verifier));
  const challenge = base64Url(new Uint8Array(digest));
  const redirectUri = googleRedirectUri(request);
  const url = new URL("https://accounts.google.com/o/oauth2/v2/auth");
  url.searchParams.set("client_id", credentials.clientId);
  url.searchParams.set("redirect_uri", redirectUri);
  url.searchParams.set("response_type", "code");
  url.searchParams.set("scope", "openid email profile");
  url.searchParams.set("state", state);
  url.searchParams.set("code_challenge", challenge);
  url.searchParams.set("code_challenge_method", "S256");
  url.searchParams.set("prompt", "select_account");
  return { url: url.toString(), state, verifier, nextPath: safeCustomerPath(nextPath) };
}

async function googleCert(kid: string) {
  const response = await fetch("https://www.googleapis.com/oauth2/v3/certs");
  if (!response.ok) throw new CustomerAuthError("google-unavailable");
  const body = (await response.json()) as { keys?: Array<JsonWebKey & { kid?: string }> };
  const jwk = body.keys?.find((key) => key.kid === kid);
  if (!jwk) throw new CustomerAuthError("google-unavailable");
  return crypto.subtle.importKey("jwk", jwk, { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" }, false, ["verify"]);
}

async function verifyGoogleIdToken(idToken: string, clientId: string): Promise<GoogleIdentity> {
  const [headerPart, payloadPart, signaturePart] = idToken.split(".");
  if (!headerPart || !payloadPart || !signaturePart) throw new CustomerAuthError("google-unavailable");
  let header: { alg?: string; kid?: string };
  let payload: { iss?: string; aud?: string | string[]; exp?: number; email?: string; email_verified?: boolean | string; sub?: string; name?: string };
  try {
    header = JSON.parse(new TextDecoder().decode(base64UrlToBytes(headerPart))) as typeof header;
    payload = JSON.parse(new TextDecoder().decode(base64UrlToBytes(payloadPart))) as typeof payload;
  } catch {
    throw new CustomerAuthError("google-unavailable");
  }
  if (header.alg !== "RS256" || !header.kid) throw new CustomerAuthError("google-unavailable");
  const key = await googleCert(header.kid);
  const valid = await crypto.subtle.verify(
    "RSASSA-PKCS1-v1_5",
    key,
    base64UrlToBytes(signaturePart),
    new TextEncoder().encode(`${headerPart}.${payloadPart}`),
  );
  if (!valid) throw new CustomerAuthError("google-unavailable");
  const audience = Array.isArray(payload.aud) ? payload.aud : [payload.aud];
  const issuerOk = payload.iss === "https://accounts.google.com" || payload.iss === "accounts.google.com";
  const verified = payload.email_verified === true || payload.email_verified === "true";
  if (!issuerOk || !audience.includes(clientId) || typeof payload.exp !== "number" || payload.exp <= Math.floor(Date.now() / 1000)) {
    throw new CustomerAuthError("google-unavailable");
  }
  if (!verified) throw new CustomerAuthError("google-unverified");
  if (!payload.email || !payload.sub) throw new CustomerAuthError("google-unavailable");
  return { sub: payload.sub, email: payload.email, name: payload.name ?? "" };
}

export async function completeGoogleSignIn(
  request: Request,
  input: { code: string; state: string; expectedState: string; verifier: string },
) {
  const credentials = googleCredentials();
  if (!credentials) throw new CustomerAuthError("google-unavailable");
  if (!input.expectedState || input.expectedState !== input.state || !input.verifier || !input.code) {
    throw new CustomerAuthError("google-denied");
  }

  const redirectUri = googleRedirectUri(request);
  const tokenResponse = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      code: input.code,
      client_id: credentials.clientId,
      client_secret: credentials.clientSecret,
      redirect_uri: redirectUri,
      grant_type: "authorization_code",
      code_verifier: input.verifier,
    }),
  });
  if (!tokenResponse.ok) throw new CustomerAuthError("google-unavailable");
  const tokens = (await tokenResponse.json()) as { id_token?: string };
  if (!tokens.id_token) throw new CustomerAuthError("google-unavailable");
  const identity = await verifyGoogleIdToken(tokens.id_token, credentials.clientId);
  const customer = await linkGoogleCustomer(identity);
  await markGoogleEmailVerified(customer.id);
  return customer;
}
