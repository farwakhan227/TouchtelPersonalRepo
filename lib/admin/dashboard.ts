import { count, eq, isNull, sql } from "drizzle-orm";
import { getDb } from "@/db";
import { blogPosts, products } from "@/db/schema";
import type { RepairChannels, SalesChannels } from "@/lib/admin/source-stats";
import { fulfillmentStatusLabels, type FulfillmentStatus } from "@/lib/orders/status";
import { repairStatusLabels, type RepairStatus } from "@/lib/repairs/status";
import { getCashBalance } from "@/lib/server/admin/expenses";
import { getSourceSnapshot } from "@/lib/server/admin/stats";
import { countOrders, recentOrders } from "@/lib/server/orders/admin";
import { recentRepairBookings, repairDashboardCounts } from "@/lib/server/repairs/bookings";

export type DashboardCounts = {
  products: number;
  lowStock: number;
  outOfStock: number;
  orders: number;
  pendingOrders: number;
  repairRequests: number;
  activeRepairs: number;
  publishedPosts: number;
};

export type DashboardReport = {
  counts: DashboardCounts;
  channels: SalesChannels;
  repairChannels: RepairChannels;
  cashBalanceCents: number;
};

export type RecentOrder = {
  id: string;
  reference: string;
  customerName: string;
  status: string;
  href: string;
};

export type RecentRepair = {
  id: string;
  reference: string;
  customerName: string;
  status: string;
  href: string;
};

/**
 * Product counts come from non-archived catalog rows.
 * Order counts come from the orders table.
 * Repair counts come from repair bookings.
 * Published blog posts come from blog_posts where published is true.
 */
export async function getDashboardCounts(): Promise<DashboardReport> {
  const database = getDb();
  const [row] = await database
    .select({
      products: sql<number>`count(*)`,
      lowStock: sql<number>`coalesce(sum(case when ${products.stockQuantity} > 0 and ${products.stockQuantity} <= ${products.lowStockThreshold} then 1 else 0 end), 0)`,
      outOfStock: sql<number>`coalesce(sum(case when ${products.stockQuantity} = 0 then 1 else 0 end), 0)`,
    })
    .from(products)
    .where(isNull(products.archivedAt));
  const [orderCounts, repairCounts, published, sources, cashBalanceCents] = await Promise.all([
    countOrders(),
    repairDashboardCounts(),
    database.select({ value: count() }).from(blogPosts).where(eq(blogPosts.published, true)),
    getSourceSnapshot(),
    getCashBalance(),
  ]);

  return {
    counts: {
      products: Number(row?.products ?? 0),
      lowStock: Number(row?.lowStock ?? 0),
      outOfStock: Number(row?.outOfStock ?? 0),
      orders: orderCounts.orders,
      pendingOrders: orderCounts.pendingOrders,
      repairRequests: repairCounts.repairRequests,
      activeRepairs: repairCounts.activeRepairs,
      publishedPosts: Number(published[0]?.value ?? 0),
    },
    channels: sources.channels,
    repairChannels: sources.repairs,
    cashBalanceCents,
  };
}

export async function getRecentOrders(): Promise<RecentOrder[]> {
  const rows = await recentOrders();
  return rows.map((row) => ({
    id: row.id,
    reference: row.reference,
    customerName: row.customerName,
    status: fulfillmentStatusLabels[row.status as FulfillmentStatus] ?? row.status,
    href: `/admin/orders/${row.id}`,
  }));
}

export async function getRecentRepairs(): Promise<RecentRepair[]> {
  const rows = await recentRepairBookings();
  return rows.map((row) => ({
    id: row.id,
    reference: row.repairNumber,
    customerName: row.customerName,
    status: repairStatusLabels[row.status as RepairStatus] ?? row.status,
    href: `/admin/repairs/${row.id}`,
  }));
}
