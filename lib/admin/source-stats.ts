export type SourceCount = { count: number; revenue: number };

export type SalesChannels = {
  online: SourceCount;
  walkIn: SourceCount;
  combined: SourceCount;
};

export type RepairChannels = {
  online: number;
  walkIn: number;
  total: number;
  submitted: number;
  pending: number;
  inProgress: number;
  completed: number;
  cancelled: number;
};

const pendingRepairStatuses = new Set(["reviewing", "awaiting-device"]);
const inProgressRepairStatuses = new Set(["diagnosing", "awaiting-approval", "repairing", "awaiting-parts", "ready-for-pickup"]);

export function summarizeSalesChannels(rows: { source: string; count: number; revenue: number }[]): SalesChannels {
  const empty = { count: 0, revenue: 0 };
  const online = { ...empty };
  const walkIn = { ...empty };
  for (const row of rows) {
    const target = row.source === "walk-in" ? walkIn : row.source === "online" ? online : null;
    if (!target) continue;
    target.count += row.count;
    target.revenue += row.revenue;
  }
  return {
    online,
    walkIn,
    combined: { count: online.count + walkIn.count, revenue: online.revenue + walkIn.revenue },
  };
}

export function summarizeRepairChannels(rows: { source: string; status: string; count: number }[]): RepairChannels {
  const repairs: RepairChannels = {
    online: 0,
    walkIn: 0,
    total: 0,
    submitted: 0,
    pending: 0,
    inProgress: 0,
    completed: 0,
    cancelled: 0,
  };
  for (const row of rows) {
    if (row.source === "online") repairs.online += row.count;
    else if (row.source === "walk-in") repairs.walkIn += row.count;
    else continue;
    repairs.total += row.count;
    if (row.status === "submitted") repairs.submitted += row.count;
    else if (pendingRepairStatuses.has(row.status)) repairs.pending += row.count;
    else if (inProgressRepairStatuses.has(row.status)) repairs.inProgress += row.count;
    else if (row.status === "completed") repairs.completed += row.count;
    else if (row.status === "cancelled") repairs.cancelled += row.count;
  }
  return repairs;
}
