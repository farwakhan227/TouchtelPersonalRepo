import type { DashboardCounts, RecentOrder, RecentRepair } from "@/lib/admin/dashboard";
import type { RepairChannels, SalesChannels } from "@/lib/admin/source-stats";
import { Card, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Empty, EmptyDescription, EmptyHeader } from "@/components/ui/empty";
import { formatCents } from "@/lib/server/catalog/text";
import Link from "next/link";

const summaryCards: { key: keyof DashboardCounts; label: string }[] = [
  { key: "products", label: "Products" },
  { key: "lowStock", label: "Low Stock" },
  { key: "outOfStock", label: "Out of Stock" },
  { key: "orders", label: "Orders" },
  { key: "pendingOrders", label: "Pending Orders" },
  { key: "repairRequests", label: "Repair Requests" },
  { key: "activeRepairs", label: "Active Repair" },
  { key: "publishedPosts", label: "Published Blog Posts" },
];

export function DashboardView({
  counts,
  channels,
  repairChannels,
  cashBalanceCents,
  orders,
  repairs,
}: {
  counts: DashboardCounts;
  channels: SalesChannels;
  repairChannels: RepairChannels;
  cashBalanceCents: number;
  orders: RecentOrder[];
  repairs: RecentRepair[];
}) {
  return (
    <div className="admin-dashboard">
      {/* Cash in vault section hidden for now. Uncomment to show it again.
      <section className="admin-panel-card" aria-label="Cash Balance">
        <h2>Cash Balance</h2>
        <p>Current cash in the vault. Manage deposits and expenses from Expenses.</p>
        <div className="admin-stat-value">{formatCents(cashBalanceCents)}</div>
        <p><Link href="/admin/expenses">Open Expenses</Link></p>
      </section>
      */}
      <section className="admin-stat-grid" aria-label="Summary">
        {summaryCards.map((card) => (
          <Card key={card.key} className="admin-stat-card gap-0 border-[#e5e9ee] bg-white py-0 text-[#101113] shadow-none">
            <CardHeader className="gap-2 px-4 py-4">
              <CardDescription className="text-xs font-semibold tracking-wide text-[#5a6270] uppercase">
                {card.label}
              </CardDescription>
              <CardTitle className="admin-stat-value">{counts[card.key]}</CardTitle>
            </CardHeader>
          </Card>
        ))}
      </section>
      <SourceCards
        title="Sales"
        note="Paid orders that are not cancelled. Revenue is the product subtotal before tax and delivery. Online plus walk-in equals the combined total."
        cards={[
          ["Online sales", String(channels.online.count)],
          ["Walk-in sales", String(channels.walkIn.count)],
          ["Combined sales", String(channels.combined.count)],
          ["Online revenue", formatCents(channels.online.revenue)],
          ["Walk-in revenue", formatCents(channels.walkIn.revenue)],
          ["Total revenue", formatCents(channels.combined.revenue)],
        ]}
      />
      <SourceCards
        title="Repairs"
        note="Every repair record. Pending is Reviewing and Awaiting device. In progress is Diagnosing, Awaiting approval, Repairing, Awaiting parts, and Ready for pickup. Online plus walk-in equals the total. Submitted, pending, in progress, completed, and cancelled also add up to that total."
        cards={[
          ["Online repairs", String(repairChannels.online)],
          ["Walk-in repairs", String(repairChannels.walkIn)],
          ["Total repairs", String(repairChannels.total)],
          ["Submitted", String(repairChannels.submitted)],
          ["Pending", String(repairChannels.pending)],
          ["In progress", String(repairChannels.inProgress)],
          ["Completed", String(repairChannels.completed)],
          ["Cancelled", String(repairChannels.cancelled)],
        ]}
      />
      <div className="admin-split">
        <RecentPanel title="Recent Orders" emptyLabel="No orders yet" rows={orders} />
        <RecentPanel title="Recent Repair Requests" emptyLabel="No repair requests yet" rows={repairs} />
      </div>
    </div>
  );
}

function SourceCards({ title, note, cards }: { title: string; note: string; cards: [string, string][] }) {
  return (
    <section className="admin-panel-card" aria-labelledby={title.toLowerCase()}>
      <h2 id={title.toLowerCase()}>{title}</h2>
      <p>{note}</p>
      <div className="admin-stat-grid">
        {cards.map(([label, value]) => (
          <Card key={label} className="admin-stat-card gap-0 border-[#e5e9ee] bg-white py-0 text-[#101113] shadow-none">
            <CardHeader className="gap-2 px-4 py-4">
              <CardDescription className="text-xs font-semibold tracking-wide text-[#5a6270] uppercase">{label}</CardDescription>
              <CardTitle className="admin-stat-value">{value}</CardTitle>
            </CardHeader>
          </Card>
        ))}
      </div>
    </section>
  );
}

function RecentPanel({
  title,
  emptyLabel,
  rows,
}: {
  title: string;
  emptyLabel: string;
  rows: { id: string; reference: string; customerName: string; status: string; href?: string }[];
}) {
  return (
    <section className="admin-panel-card" aria-labelledby={title.replaceAll(" ", "-").toLowerCase()}>
      <h2 id={title.replaceAll(" ", "-").toLowerCase()}>{title}</h2>
      {rows.length === 0 ? (
        <Empty className="border-0 bg-transparent px-0 py-8 md:py-8">
          <EmptyHeader>
            <EmptyDescription className="text-sm text-[#5a6270]">{emptyLabel}</EmptyDescription>
          </EmptyHeader>
        </Empty>
      ) : (
        <ul className="admin-recent-list">
          {rows.map((row) => (
            <li key={row.id}>
              {row.href ? <Link href={row.href}><strong>{row.reference}</strong></Link> : <strong>{row.reference}</strong>}
              <span>{row.customerName}</span>
              <span>{row.status}</span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
