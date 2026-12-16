import type { Metadata } from "next";
import { PrintStatsButton, type StatsPrintData } from "@/components/admin/print-stats";
import { contact } from "@/lib/contact";
import { StatsPeriodFilters } from "@/components/admin/stats-period-filters";
import { resolveStatsPeriod, statsInteger, type StatsParams } from "@/lib/admin/stats-period";
import { getDailySaleSummary, getPaymentMethodSummary, getSalesStats } from "@/lib/server/admin/stats";
import { requireAdminCapability } from "@/lib/server/admin/access";
import { formatCents } from "@/lib/server/catalog/text";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Sales & Repairs Stats · Admin" };

function shareLabel(sharePercent: number) {
  return `${sharePercent.toFixed(1)}% of total`;
}

export default async function StatsPage({ searchParams }: { searchParams: Promise<StatsParams> }) {
  await requireAdminCapability("payments");
  const params = await searchParams;
  const period = resolveStatsPeriod(params);
  const [stats, daily, payments] = await Promise.all([
    period.error ? Promise.resolve(null) : getSalesStats(period),
    period.error ? Promise.resolve(null) : getDailySaleSummary(period),
    period.error ? Promise.resolve(null) : getPaymentMethodSummary(period),
  ]);
  const printData: StatsPrintData = {
    businessName: contact.businessName,
    from: period.from,
    to: period.to,
    daily: daily ? {
      title: "Daily sale summary",
      note: "Paid sales use total charged; walk-in repairs use completed final cost.",
      rows: daily.channels.map((row) => ({ label: row.label, amount: formatCents(row.amountCents), share: shareLabel(row.sharePercent) })),
      total: { label: "Total", amount: formatCents(daily.totalCents) },
    } : null,
    payments: payments ? {
      title: "Payment method statistics",
      note: "Walk-in and repair tenders use payment rows; online paid orders use checkout method (COD counts as cash).",
      rows: payments.methods.map((row) => ({ label: row.label, amount: formatCents(row.amountCents), share: shareLabel(row.sharePercent) })),
      total: { label: "Total", amount: formatCents(payments.totalCents) },
    } : null,
  };
  const maximum = stats?.trend.reduce((max, row) => Math.max(max, row.products, row.repairs), 1) ?? 1;
  return <div className="admin-catalog admin-stats">
    <section className="admin-panel-card">
      <h1>Sales & Repairs Stats</h1>
      <p>Today, this week, this month, or a custom period. Calendar dates use Toronto time; weeks start Monday. All amounts are CAD.</p>
      <StatsPeriodFilters
        key={`${period.period}-${period.error ? `${params.from}-${params.to}` : `${period.from}-${period.to}`}`}
        period={period.period}
        from={period.error ? (params.from || period.from) : period.from}
        to={period.error ? (params.to || period.to) : period.to}
      >
        <PrintStatsButton data={printData} />
      </StatsPeriodFilters>
      <p>Changing the period updates From / To. Editing the dates switches to Custom dates.</p>
    </section>
    {period.error ? <p className="admin-notice admin-notice-error" role="alert">{period.error}</p> : null}
    {daily ? <section className="admin-panel-card">
      <h2>Daily sale summary</h2>
      <p>{daily.from} — {daily.to} (inclusive, Toronto). Paid sales use total charged; walk-in repairs use completed final cost.</p>
      <div className="admin-stat-grid admin-stat-grid-4">
        {[
          ...daily.channels.map((row) => [row.label, formatCents(row.amountCents), shareLabel(row.sharePercent)] as const),
          ["Total", formatCents(daily.totalCents), "All channels"] as const,
        ].map(([label, value, detail]) => (
          <section className="admin-panel-card admin-stat-card" key={label}>
            <h2>{label}</h2>
            <div className="admin-stat-value">{value}</div>
            <p>{detail}</p>
          </section>
        ))}
      </div>
      <div className="admin-table-wrap">
        <table className="admin-table admin-stats-breakdown">
          <caption>Channel breakdown for the selected period.</caption>
          <thead>
            <tr>
              <th scope="col">Channel</th>
              <th scope="col">Amount</th>
              <th scope="col">Share</th>
              <th scope="col">Comparison</th>
            </tr>
          </thead>
          <tbody>
            {daily.channels.map((row) => (
              <tr key={row.key}>
                <td>
                  <span className={`admin-stats-method-dot admin-stats-channel-${row.key}`} aria-hidden="true" />
                  {row.label}
                </td>
                <td>{formatCents(row.amountCents)}</td>
                <td>{shareLabel(row.sharePercent)}</td>
                <td>
                  <div className="admin-stats-bars" aria-hidden="true">
                    <span className={`admin-stats-channel-${row.key}`} style={{ width: `${row.sharePercent}%` }} />
                  </div>
                </td>
              </tr>
            ))}
            {daily.totalCents === 0 ? <tr><td colSpan={4}>No paid sales or completed walk-in repairs in this period.</td></tr> : null}
          </tbody>
        </table>
      </div>
    </section> : null}
    {payments ? <section className="admin-panel-card">
      <h2>Payment method statistics</h2>
      <p>{payments.from} — {payments.to} (inclusive, Toronto). Walk-in and repair tenders use payment rows; online paid orders use checkout method (COD counts as cash).</p>
      <div className="admin-stat-grid admin-stat-grid-3">
        {payments.methods.map((row) => (
          <section className="admin-panel-card admin-stat-card" key={row.key}>
            <h2>{row.label}</h2>
            <div className="admin-stat-value">{formatCents(row.amountCents)}</div>
            <p>{shareLabel(row.sharePercent)}</p>
          </section>
        ))}
      </div>
      <div className="admin-table-wrap">
        <table className="admin-table admin-stats-breakdown">
          <caption>Payment method breakdown for the selected period.</caption>
          <thead>
            <tr>
              <th scope="col">Method</th>
              <th scope="col">Amount</th>
              <th scope="col">Share</th>
              <th scope="col">Comparison</th>
            </tr>
          </thead>
          <tbody>
            {payments.methods.map((row) => (
              <tr key={row.key}>
                <td>
                  <span className={`admin-stats-method-dot admin-stats-method-${row.key}`} aria-hidden="true" />
                  {row.label}
                </td>
                <td>{formatCents(row.amountCents)}</td>
                <td>{shareLabel(row.sharePercent)}</td>
                <td>
                  <div className="admin-stats-bars" aria-hidden="true">
                    <span className={`admin-stats-method-${row.key}`} style={{ width: `${row.sharePercent}%` }} />
                  </div>
                </td>
              </tr>
            ))}
            {payments.totalCents === 0 ? <tr><td colSpan={4}>No cash, card, or e-transfer payments in this period.</td></tr> : null}
          </tbody>
        </table>
      </div>
    </section> : null}
    {stats ? <>
      <p className="admin-stats-period">{period.from} — {period.to} (inclusive, Toronto)</p>
      <div className="admin-stat-grid">
        {[
          ["Product revenue", formatCents(stats.sales.revenue), `${stats.sales.orders} paid orders · ${stats.sales.units} units sold`],
          ["Repair revenue", formatCents(stats.repairs.revenue), `${stats.repairs.count} completed repairs · before tax`],
          ["Repair tax collected", formatCents(stats.repairs.tax), "HST on completed repairs with a tax breakdown"],
          ["Combined revenue", formatCents(statsInteger(stats.sales.revenue + stats.repairs.revenue)), "Product revenue + repair revenue (before tax)"],
          ["Order payments", formatCents(stats.sales.paid), `Includes ${formatCents(stats.sales.tax)} tax + ${formatCents(stats.sales.delivery)} delivery`],
        ].map(([label, value, detail]) => <section className="admin-panel-card admin-stat-card" key={label}>
          <h2>{label}</h2><div className="admin-stat-value">{value}</div><p>{detail}</p>
        </section>)}
      </div>
      <section className="admin-panel-card">
        <h2>Online and walk-in sales</h2>
        <p>These use the same paid, non-cancelled orders as Product revenue. Combined sales equal that order count, and total revenue equals product revenue.</p>
        <div className="admin-stat-grid">
          {[
            ["Online sales", String(stats.channels.online.count)],
            ["Walk-in sales", String(stats.channels.walkIn.count)],
            ["Combined sales", String(stats.channels.combined.count)],
            ["Online revenue", formatCents(stats.channels.online.revenue)],
            ["Walk-in revenue", formatCents(stats.channels.walkIn.revenue)],
            ["Total revenue", formatCents(stats.channels.combined.revenue)],
          ].map(([label, value]) => <section className="admin-panel-card admin-stat-card" key={label}>
            <h2>{label}</h2><div className="admin-stat-value">{value}</div>
          </section>)}
        </div>
      </section>
      <section className="admin-panel-card">
        <h2>Online and walk-in repairs</h2>
        <p>Repairs created in this period, counted by their current status. Pending is Reviewing and Awaiting device. In progress is Diagnosing, Awaiting approval, Repairing, Awaiting parts, and Ready for pickup. Submitted, pending, in progress, completed, and cancelled add up to total repairs. Completed repair revenue above still uses the completion date.</p>
        <div className="admin-stat-grid">
          {[
            ["Online repairs", String(stats.repairChannels.online)],
            ["Walk-in repairs", String(stats.repairChannels.walkIn)],
            ["Total repairs", String(stats.repairChannels.total)],
            ["Submitted", String(stats.repairChannels.submitted)],
            ["Pending", String(stats.repairChannels.pending)],
            ["In progress", String(stats.repairChannels.inProgress)],
            ["Completed", String(stats.repairChannels.completed)],
            ["Cancelled", String(stats.repairChannels.cancelled)],
          ].map(([label, value]) => <section className="admin-panel-card admin-stat-card" key={label}>
            <h2>{label}</h2><div className="admin-stat-value">{value}</div>
          </section>)}
        </div>
      </section>
      <section className="admin-panel-card">
        <h2>Products vs repairs</h2>
        <p>Product revenue excludes saved tax and delivery. Repair revenue is the amount before tax; repairs saved before the tax options existed use their final cost. Repair tax collected is shown separately. {stats.repairs.unpriced} completed repairs have no final cost and contribute no revenue.</p>
        <p>Product sales use the paid date (verified date, then order date for older records). Cancelled orders and every payment status other than paid, including refunded, are excluded. Repairs use the completion date.</p>
        <div className="admin-table-wrap"><table className="admin-table admin-stats-trend">
          <caption>Revenue trend for the selected period ({period.group} grouping). Weekly and monthly labels show the interval start; totals include only selected dates. Intervals with no records are omitted.</caption>
          <thead><tr><th scope="col">Interval start</th><th scope="col">Products</th><th scope="col">Repairs</th><th scope="col">Comparison</th></tr></thead>
          <tbody>{stats.trend.map(row => <tr key={row.date}>
            <td>{row.date}</td><td>{formatCents(row.products)}</td><td>{formatCents(row.repairs)}</td>
            <td><div className="admin-stats-bars" aria-hidden="true">
              <span className="admin-stats-bar-products" style={{ width: `${row.products / maximum * 100}%` }} />
              <span className="admin-stats-bar-repairs" style={{ width: `${row.repairs / maximum * 100}%` }} />
            </div></td>
          </tr>)}{stats.trend.length === 0 ? <tr><td colSpan={4}>No paid product sales or completed repairs in this period.</td></tr> : null}</tbody>
        </table></div>
        <p><span className="admin-stats-key admin-stats-bar-products" /> Products <span className="admin-stats-key admin-stats-bar-repairs" /> Repairs</p>
      </section>
      <div className="admin-split">
        <section className="admin-panel-card"><h2>Top-selling products</h2><p>Ranked by units sold. Names and revenue use order item snapshots, including archived or deleted products.</p>
          <div className="admin-table-wrap"><table className="admin-table"><thead><tr><th scope="col">Product</th><th scope="col">Units sold</th><th scope="col">Revenue</th></tr></thead>
            <tbody>{stats.topProducts.map(row => <tr key={row.key}><td>{row.name}</td><td>{row.units}</td><td>{formatCents(row.revenue)}</td></tr>)}
              {!stats.topProducts.length ? <tr><td colSpan={3}>No products sold in this period.</td></tr> : null}</tbody>
          </table></div>
        </section>
        <section className="admin-panel-card"><h2>Top repair / service types</h2><p>Ranked by completed repairs. Revenue uses recorded final costs.</p>
          <div className="admin-table-wrap"><table className="admin-table"><thead><tr><th scope="col">Service type</th><th scope="col">Completed</th><th scope="col">Revenue</th></tr></thead>
            <tbody>{stats.topServices.map(row => <tr key={row.name}><td>{row.name}</td><td>{row.count}</td><td>{formatCents(row.revenue)}</td></tr>)}
              {!stats.topServices.length ? <tr><td colSpan={3}>No completed repairs in this period.</td></tr> : null}</tbody>
          </table></div>
        </section>
      </div>
    </> : null}
  </div>;
}
