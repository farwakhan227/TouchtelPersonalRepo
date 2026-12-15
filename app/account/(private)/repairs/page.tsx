import { formatTorontoDateTime } from "@/lib/admin/calendar-date";
import { customerRepairStatusLabels } from "@/lib/repairs/status";
import { getCurrentCustomer } from "@/lib/server/customer-auth";
import { listCustomerRepairs } from "@/lib/server/repairs/bookings";
import type { Metadata } from "next";
import { redirect } from "next/navigation";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "My repairs | TouchTel" };

function formatWhen(value: string) {
  return formatTorontoDateTime(value);
}

export default async function CustomerRepairsPage() {
  const customer = await getCurrentCustomer();
  if (!customer) redirect("/login");
  const repairs = await listCustomerRepairs(customer.id);

  return (
    <>
      <p className="commerce-eyebrow">MY REPAIRS</p>
      <h1>Your repairs</h1>
      {repairs.length ? (
        <ul className="order-list order-list-full">
          {repairs.map((repair) => (
            <li key={repair.repairNumber}>
              <a href={`/account/repairs/${repair.repairNumber}`}>
                <strong>{repair.repairNumber}</strong>
                <span>{formatWhen(repair.createdAt)}</span>
                <span>{repair.deviceType} · {repair.model}</span>
                <span>{repair.serviceType}</span>
                <span>{customerRepairStatusLabels[repair.status]}</span>
              </a>
            </li>
          ))}
        </ul>
      ) : (
        <p>You have no repair requests yet. Guest repairs stay on the device used to book them unless you were signed in.</p>
      )}
    </>
  );
}
