import { publicURL } from "@/lib/server/public-url";
import { decideRepair } from "@/lib/server/repairs/bookings";
import { RepairError } from "@/lib/server/repairs/errors";
import { isRepairNumber } from "@/lib/repairs/status";
import { NextResponse } from "next/server";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  const form = await request.formData();
  const repairNumber = String(form.get("repairNumber") ?? "");
  const fallback = isRepairNumber(repairNumber) ? `/repairs/${repairNumber}` : "/book-a-repair";
  try {
    const destination = await decideRepair(repairNumber, String(form.get("decision") ?? ""));
    const url = publicURL(destination, request);
    url.searchParams.set("saved", "decision");
    return NextResponse.redirect(url, 303);
  } catch (error) {
    const code = error instanceof RepairError ? error.code : "unavailable";
    if (!(error instanceof RepairError)) console.error("Repair decision failed");
    const url = publicURL(fallback, request);
    url.searchParams.set("error", code);
    return NextResponse.redirect(url, 303);
  }
}
