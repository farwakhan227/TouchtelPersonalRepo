import { InStoreSale } from "@/components/admin/in-store-sale";
import { RecentWalkInSales } from "@/components/admin/recent-walk-in-sales";
import type { Metadata } from "next";

export const metadata: Metadata = { title: "In-Store Sale · Admin" };

export default async function InStoreSalePage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; product?: string; from?: string; to?: string; page?: string }>;
}) {
  const params = await searchParams;
  return (
    <div className="admin-sales-page">
      <InStoreSale />
      <RecentWalkInSales q={params.q} product={params.product} from={params.from} to={params.to} page={params.page} />
    </div>
  );
}
