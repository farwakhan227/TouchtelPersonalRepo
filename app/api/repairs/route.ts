import { convertGuest } from '@/lib/server/customers/guest-conversion';
import { REPAIR_ACCESS_COOKIE, rememberRepairAccess } from "@/lib/server/repairs/access";
import { createRepairBooking } from "@/lib/server/repairs/bookings";
import { RepairError } from "@/lib/server/repairs/errors";
import { NextResponse } from "next/server";

export const dynamic = "force-dynamic";

/** Relative Location so the booking fetch stays on the page origin instead of APP_URL. */
function sameOriginRedirect(path: string) {
  if (!path.startsWith("/") || path.startsWith("//")) throw new Error("Repair redirect must stay on this site.");
  return new NextResponse(null, { status: 303, headers: { Location: path } });
}

export async function POST(request: Request) {
  if (request.headers.has("x-repair-photo-path") || request.headers.has("x-repair-photo-stored")) {
    return new NextResponse(null, { status: 400 });
  }
  try {
    const form = await request.formData();
    const created = await createRepairBooking(form, null);
    const destination = created.customerId
      ? `/account/repairs/${created.repairNumber}?submitted=1`
      : `/repairs/${created.repairNumber}?submitted=1`;
    const response = sameOriginRedirect(destination);
    const raw = request.headers.get("cookie")?.split(";").map((part) => part.trim()).find((part) => part.startsWith(`${REPAIR_ACCESS_COOKIE}=`))?.slice(REPAIR_ACCESS_COOKIE.length + 1) ?? "";
    let existing = raw;
    try {
      existing = decodeURIComponent(raw);
    } catch {
      existing = "";
    }
    let accountUrl = "";
    if (!created.customerId) { try { accountUrl = (await convertGuest('repair', created.repairNumber, response, request)).accountUrl ?? ""; } catch { console.error('Guest conversion failed'); } }
    if (accountUrl) {
      response.cookies.set("guest_account_link", accountUrl, {
        httpOnly: false,
        secure: process.env.NODE_ENV === "production",
        sameSite: "lax",
        path: "/",
        maxAge: 300,
      });
    }
    rememberRepairAccess(response, created.customerId ? existing : '', created.accessToken);
    return response;
  } catch (error) {
    const code = error instanceof RepairError ? error.code : "unavailable";
    if (!(error instanceof RepairError)) console.error("Repair booking failed");
    const errorCode = code === "photo-type" || code === "photo-size" ? code : code === "invalid" ? "invalid" : "unavailable";
    return sameOriginRedirect(`/book-a-repair?error=${encodeURIComponent(errorCode)}`);
  }
}
