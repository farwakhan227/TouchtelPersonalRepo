import { GuestAccountNotice } from "@/components/account/guest-account-notice";
import { RepairTracker } from "@/components/repair/repair-tracker";
import { SiteFooter } from "@/components/site/site-footer";
import { SiteHeader } from "@/components/site/site-header";
import { getAccessibleRepair } from "@/lib/server/repairs/bookings";
import { noIndexMetadata } from "@/lib/seo";
import type { Metadata } from "next";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Repair | TouchTel", ...noIndexMetadata };

export default async function PublicRepairPage({
  params,
  searchParams,
}: {
  params: Promise<{ repairNumber: string }>;
  searchParams: Promise<{ submitted?: string; saved?: string; error?: string; returnError?: string }>;
}) {
  const { repairNumber } = await params;
  const query = await searchParams;
  const repair = await getAccessibleRepair(decodeURIComponent(repairNumber));

  return (
    <>
      <SiteHeader active="Book a Repair" />
      <main id="main" className="container account-shell">
        {repair ? (
          <RepairTracker repair={repair} submitted={query.submitted === "1"} saved={query.saved === "decision"} returnSaved={query.saved === "return"} error={query.error ?? ""} returnError={query.returnError ?? ""} returnPath={`/repairs/${repair.repairNumber}`} />
        ) : (
          <article className="repair-track">
            <h1>Repair not available</h1>
            <p>We could not find a repair for this link. Sign in to view repairs on your account, or use the confirmation from the device you used to book.</p>
          </article>
        )}
      </main>
      <GuestAccountNotice />
      <SiteFooter />
    </>
  );
}
