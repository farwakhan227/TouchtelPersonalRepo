import { getCurrentCustomer } from "@/lib/server/customer-auth";
import { NextResponse } from "next/server";

export const dynamic = "force-dynamic";

export async function GET() {
  const customer = await getCurrentCustomer();
  return NextResponse.json({ customer: customer ? { name: customer.name } : null });
}
