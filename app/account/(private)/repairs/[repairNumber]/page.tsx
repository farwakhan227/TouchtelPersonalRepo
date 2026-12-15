import { RepairTracker } from "@/components/repair/repair-tracker";
import { getCurrentCustomer } from "@/lib/server/customer-auth";
import { getCustomerRepair } from "@/lib/server/repairs/bookings";
import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Repair | TouchTel" };

export default async function CustomerRepairPage({
  params,
  searchParams,
}: {
  params: Promise<{ repairNumber: string }>;
  searchParams: Promise<{ submitted?: string; saved?: string; error?: string; returnError?: string }>;
}) {
  const customer = await getCurrentCustomer();
  if (!customer) redirect("/login");
  const { repairNumber } = await params;
  const query = await searchParams;
  const repair = await getCustomerRepair(customer.id, decodeURIComponent(repairNumber));
  if (!repair) notFound();

  return <RepairTracker repair={repair} submitted={query.submitted === "1"} saved={query.saved === "decision"} returnSaved={query.saved === "return"} error={query.error ?? ""} returnError={query.returnError ?? ""} returnPath={`/account/repairs/${repair.repairNumber}`} />;
}
