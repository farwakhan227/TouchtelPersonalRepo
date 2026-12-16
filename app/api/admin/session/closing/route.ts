import { NextResponse } from "next/server";
import { markAdminSessionClosing } from "@/lib/server/admin-auth";
import { adminRequestOriginAllowed } from "@/lib/server/admin/request-origin";

export const dynamic = "force-dynamic";

/** Sent by the browser (sendBeacon) when an admin tab is closed or left. */
export async function POST(request: Request) {
  // Browsers mark a page's own beacon as same-origin; accept that or the usual origin check.
  const sameOrigin = request.headers.get("sec-fetch-site") === "same-origin";
  if (!sameOrigin && !adminRequestOriginAllowed(request)) return new NextResponse(null, { status: 403 });
  await markAdminSessionClosing().catch(() => undefined);
  return new NextResponse(null, { status: 204 });
}
