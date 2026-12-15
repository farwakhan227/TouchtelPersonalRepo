import { publicOrigin } from "@/lib/server/public-url";

const localHosts = new Set(["localhost", "127.0.0.1", "[::1]"]);
const liveHosts = new Set([
  "touchtel.ca",
  "www.touchtel.ca",
  "prod.touchtel.ca",
  "www.prod.touchtel.ca",
]);

function isLiveSiteOrigin(origin: string) {
  try {
    const url = new URL(origin);
    return url.protocol === "https:" && !url.port && liveHosts.has(url.hostname);
  } catch {
    return false;
  }
}

/** CSRF check: development accepts the page's own localhost origin; production accepts either live host. */
export function adminRequestOriginAllowed(request: Request) {
  const origin = request.headers.get("origin");
  if (!origin || origin === "null") return false;
  const incoming = new URL(request.url);
  if (process.env.NODE_ENV === "development" && localHosts.has(incoming.hostname)) {
    return origin === incoming.origin;
  }
  try {
    const expected = publicOrigin(request);
    if (process.env.NODE_ENV === "production") {
      const live = new URL(expected);
      if (live.protocol !== "https:" || live.port || !liveHosts.has(live.hostname)) return false;
      // Accept apex/www and prod/www.prod — APP_URL is the canonical host for emails/OAuth only.
      return isLiveSiteOrigin(origin);
    }
    return origin === expected;
  } catch {
    return false;
  }
}
