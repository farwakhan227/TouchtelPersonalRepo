import { DashboardView } from "@/components/admin/dashboard-view";
import { getDashboardCounts, getRecentOrders, getRecentRepairs } from "@/lib/admin/dashboard";

export const dynamic = "force-dynamic";

export default async function AdminHomePage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string }>;
}) {
  const params = await searchParams;
  const report = await getDashboardCounts();
  const [orders, repairs] = await Promise.all([getRecentOrders(), getRecentRepairs()]);
  return (
    <>
      {params.error === "forbidden" ? <p className="admin-banner admin-banner-error">You do not have access to that section.</p> : null}
      <DashboardView counts={report.counts} channels={report.channels} repairChannels={report.repairChannels} cashBalanceCents={report.cashBalanceCents} orders={orders} repairs={repairs} />
    </>
  );
}
