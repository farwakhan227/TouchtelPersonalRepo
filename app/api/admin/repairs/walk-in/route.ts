import { NextResponse } from "next/server";
import { adminCan } from "@/lib/admin/permissions";
import { adminRequestOriginAllowed } from "@/lib/server/admin/request-origin";
import { getCurrentAdmin } from "@/lib/server/admin-auth";
import { createWalkInRepair } from "@/lib/server/repairs/bookings";
import { RepairError } from "@/lib/server/repairs/errors";

export const dynamic = "force-dynamic";

const messages: Record<string, string> = {
  "invalid-name": "Enter the customer's name.",
  "invalid-phone": "Enter a Canadian phone number, such as 416-555-0199.",
  "invalid-email": "Enter a valid email address, or leave it blank.",
  "invalid-customer": "Choose a saved customer, or enter a new customer name.",
  invalid: "Check the device, brand, model, service, and description.",
  "photo-type": "Upload a JPG, PNG, or WEBP photo.",
  "photo-size": "That photo is too large.",
  unavailable: "The repair could not be saved. Try again.",
};

export async function POST(request: Request) {
  const admin = await getCurrentAdmin();
  if (!admin) return NextResponse.json({ error: "Sign in to the admin again." }, { status: 401 });
  if (!adminCan(admin.role, "repairs")) return NextResponse.json({ error: "Repair permission is required." }, { status: 403 });
  if (!adminRequestOriginAllowed(request)) return NextResponse.json({ error: "Invalid request origin." }, { status: 403 });
  try {
    const created = await createWalkInRepair(await request.formData(), request);
    return NextResponse.json(created, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    const code = error instanceof RepairError ? error.code : "unavailable";
    if (!(error instanceof RepairError)) console.error("Walk-in repair failed");
    return NextResponse.json({ error: code, message: messages[code] ?? messages.unavailable }, { status: 400, headers: { "Cache-Control": "no-store" } });
  }
}
