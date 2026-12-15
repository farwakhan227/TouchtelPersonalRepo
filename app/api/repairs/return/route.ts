import { saveRepairReturnOption } from "@/lib/server/repairs/bookings";
import { RepairError } from "@/lib/server/repairs/errors";
import { isRepairNumber } from "@/lib/repairs/status";
import { NextResponse } from "next/server";

export const dynamic = "force-dynamic";

function sameOriginRedirect(path: string) {
  if (!path.startsWith("/") || path.startsWith("//")) throw new Error("Repair redirect must stay on this site.");
  return new NextResponse(null, { status: 303, headers: { Location: path } });
}

export async function POST(request: Request) {
  const form = await request.formData();
  const repairNumber = String(form.get("repairNumber") ?? "");
  const accountPath = `/account/repairs/${repairNumber}`;
  const publicPath = `/repairs/${repairNumber}`;
  const requested = String(form.get("next") ?? "");
  const fallback = requested === accountPath || requested === publicPath ? requested : isRepairNumber(repairNumber) ? publicPath : "/book-a-repair";
  try {
    await saveRepairReturnOption(repairNumber, form);
    return sameOriginRedirect(`${fallback}?saved=return`);
  } catch (error) {
    const code = error instanceof RepairError ? error.code : "unavailable";
    if (!(error instanceof RepairError)) console.error("Repair return option failed");
    return sameOriginRedirect(`${fallback}?returnError=${encodeURIComponent(code)}`);
  }
}
