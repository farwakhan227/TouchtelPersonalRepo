import { NextResponse } from "next/server";
import { keepAdminSessionAlive } from "@/lib/server/admin-auth";
import { adminRequestOriginAllowed } from "@/lib/server/admin/request-origin";

export const dynamic = "force-dynamic";

/** Sent by open admin pages so a tab that was only reloading or navigating does not lose its session. */
export async function POST(request: Request) {
  if (!adminRequestOriginAllowed(request)) return new NextResponse(null, { status: 403 });
  const alive = await keepAdminSessionAlive().catch(() => false);
  return new NextResponse(null, { status: alive ? 204 : 401 });
}
