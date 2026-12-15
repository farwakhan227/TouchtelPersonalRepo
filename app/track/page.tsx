import { SiteHeader } from "@/components/site/site-header";
import { SiteFooter } from "@/components/site/site-footer";
import { formatTorontoDateTime } from "@/lib/admin/calendar-date";
import { getRepairTrackingStatus } from "@/lib/server/repairs/bookings";
import { getOrderTrackingStatus } from "@/lib/server/orders/admin";
import { repairStatusLabels } from "@/lib/repairs/status";
import { fulfillmentStatusLabels, isFulfillmentStatus } from "@/lib/orders/status";
import { formatMoney } from "@/lib/catalog/products";
import { publicPageMetadata } from "@/lib/seo";
import type { Metadata } from "next";
import "./track.css";

export const dynamic = "force-dynamic";
export const metadata: Metadata = publicPageMetadata({
  title: "Track | TouchTel",
  description: "Track your TouchTel repair or order status online with your reference number.",
  pathname: "/track",
});

function displayDate(value: string) {
  return formatTorontoDateTime(value);
}

export default async function TrackPage({ searchParams }: { searchParams: Promise<{ id?: string }> }) {
  const query = await searchParams;
  const id = (query.id ?? "").trim();
  let tracking: { details: [string, string][]; history: { status: string; createdAt: string }[] } | null = null;
  if (id && id.length <= 100) {
    const repair = await getRepairTrackingStatus(id);
    if (repair) {
      tracking = {
        details: [['Tracking ID', repair.trackingId], ['Type', 'Repair'], ['Current status', repairStatusLabels[repair.status]],
          ['Submitted', displayDate(repair.createdAt)], ['Last updated', displayDate(repair.updatedAt)],
          [repair.priceIsEstimate ? 'Estimated price' : 'Price', repair.totalCents == null ? 'To be confirmed' : formatMoney(repair.totalCents / 1000)],
          ['Device', repair.device], ['Service', repair.service]],
        history: repair.history.map(entry => ({ status: repairStatusLabels[entry.status], createdAt: entry.createdAt })),
      };
    } else {
      const order = await getOrderTrackingStatus(id);
      if (order) tracking = {
        details: [['Tracking ID', order.trackingId], ['Type', 'Order'], ['Current status', fulfillmentStatusLabels[order.status]],
          ['Created', displayDate(order.createdAt)], ['Last updated', displayDate(order.updatedAt)],
          ['Total', formatMoney(order.totalCents / 1000)], ['Items', order.items.map(item => item.name).join(', ')]],
        history: order.history.filter(entry => isFulfillmentStatus(entry.status))
          .map(entry => ({ status: fulfillmentStatusLabels[entry.status], createdAt: entry.createdAt })),
      };
    }
  }
  return <>
    <SiteHeader active="Account" />
    <main id="main" className="container account-shell">
      <section className="auth-card tracking-card">
        <h1>Track</h1>
        <form className="auth-fields" action="/track">
          <label>Tracking ID<input name="id" required maxLength={100} defaultValue={id} placeholder="TT-R-2026-XXXXXX" /></label>
          <button className="button" type="submit">Track</button>
        </form>
        {tracking ? <section className="tracking-result" aria-labelledby="tracking-details-title">
          <h2 id="tracking-details-title">Tracking details</h2>
          <dl className="tracking-details">{tracking.details.map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}</dl>
          <h2 id="tracking-history-title">Status history</h2>
          {tracking.history.length ? <ol className="tracking-timeline" aria-labelledby="tracking-history-title">{tracking.history.map((entry, index) =>
            <li key={index}><strong>{entry.status}</strong><time dateTime={entry.createdAt}>{displayDate(entry.createdAt)}</time></li>)}</ol> : <p>No status updates recorded.</p>}
        </section> : id ? <p role="status">Tracking ID not found</p> : null}
      </section>
    </main>
    <SiteFooter />
  </>;
}
