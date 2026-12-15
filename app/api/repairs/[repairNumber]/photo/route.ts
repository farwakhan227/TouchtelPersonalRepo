import { readableRepairPhoto } from "@/lib/server/repairs/bookings";
import { NextResponse } from "next/server";

export const dynamic = "force-dynamic";

export async function GET(_request: Request, context: { params: Promise<{ repairNumber: string }> }) {
  const { repairNumber } = await context.params;
  const photo = await readableRepairPhoto(decodeURIComponent(repairNumber));
  if (!photo) return new NextResponse(null, { status: 404 });
  return new NextResponse(Buffer.from(photo.bytes), {
    headers: {
      "content-type": photo.contentType,
      "cache-control": "private, no-store",
      "x-content-type-options": "nosniff",
    },
  });
}
