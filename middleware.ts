import { NextResponse, type NextRequest } from "next/server";
import { SEO_HOST, isSeoStagingHost } from "@/lib/seo";

/**
 * Keep one preferred public host (touchtel.ca) and stop Google indexing prod.
 * - www → apex 301
 * - prod / www.prod → serve normally with X-Robots-Tag: noindex
 */
export function middleware(request: NextRequest) {
  const host = request.headers.get("host")?.split(":")[0]?.toLowerCase() ?? "";

  if (host === "www.touchtel.ca") {
    const { pathname, search } = request.nextUrl;
    return NextResponse.redirect(`https://${SEO_HOST}${pathname}${search}`, 301);
  }

  if (host === "www.prod.touchtel.ca") {
    const { pathname, search } = request.nextUrl;
    return NextResponse.redirect(`https://prod.touchtel.ca${pathname}${search}`, 301);
  }

  if (isSeoStagingHost(host)) {
    const response = NextResponse.next();
    response.headers.set("X-Robots-Tag", "noindex, nofollow");
    return response;
  }

  return NextResponse.next();
}

export const config = {
  matcher: [
    "/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico|css|js|map|woff2?|ttf)$).*)",
  ],
};
