/**
 * Canonical origin for links that leave the server: OAuth redirects, verification,
 * password reset, invitations, and email-change links.
 * APP_URL wins over the incoming request so a proxy host is not published.
 */
export function configuredAppOrigin() {
  const raw = process.env.APP_URL?.trim() ?? "";
  if (!raw) return null;
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    throw new Error("APP_URL is invalid.");
  }
  if (url.username || url.password || (url.protocol !== "http:" && url.protocol !== "https:")) {
    throw new Error("APP_URL is invalid.");
  }
  if (process.env.NODE_ENV === "production" && url.protocol !== "https:") {
    throw new Error("APP_URL must use https in production.");
  }
  return url.origin;
}

export function publicOrigin(request?: Request) {
  const configured = configuredAppOrigin();
  if (configured) return configured;
  if (process.env.NODE_ENV === "production") throw new Error("APP_URL is required in production.");
  if (!request) throw new Error("APP_URL is required.");
  return new URL(request.url).origin;
}

export function publicURL(path: string, request?: Request) {
  const origin = publicOrigin(request);
  const url = new URL(path, `${origin}/`);
  if (url.origin !== origin) throw new Error("APP_URL is invalid.");
  return url;
}

export function publicUrl(path: string, request?: Request) {
  return publicURL(path, request).toString();
}
