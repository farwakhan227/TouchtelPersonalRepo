export const repairStatuses = [
  "submitted",
  "reviewing",
  "awaiting-device",
  "diagnosing",
  "awaiting-approval",
  "repairing",
  "awaiting-parts",
  "ready-for-pickup",
  "completed",
  "cancelled",
] as const;

export type RepairStatus = (typeof repairStatuses)[number];

export const repairStatusLabels: Record<RepairStatus, string> = {
  submitted: "Submitted",
  reviewing: "Reviewing",
  "awaiting-device": "Awaiting device",
  diagnosing: "Diagnosing",
  "awaiting-approval": "Awaiting approval",
  repairing: "Repairing",
  "awaiting-parts": "Awaiting parts",
  "ready-for-pickup": "Ready for pickup",
  completed: "Completed",
  cancelled: "Cancelled",
};

export const customerRepairStatusLabels: Record<RepairStatus, string> = {
  submitted: "Status: Received",
  reviewing: "Reviewing",
  "awaiting-device": "Waiting for your device",
  diagnosing: "Diagnosing",
  "awaiting-approval": "Awaiting your approval",
  repairing: "Repair in progress",
  "awaiting-parts": "Waiting for parts",
  "ready-for-pickup": "Ready for pickup",
  completed: "Completed",
  cancelled: "Cancelled",
};

export const customerRepairSteps = [
  "submitted",
  "reviewing",
  "diagnosing",
  "repairing",
  "ready-for-pickup",
  "completed",
] as const satisfies readonly RepairStatus[];

export const repairRequestStatuses: RepairStatus[] = ["submitted", "reviewing"];

export const activeRepairStatuses: RepairStatus[] = ["diagnosing", "awaiting-approval", "repairing", "awaiting-parts", "ready-for-pickup"];

export function isRepairStatus(value: string): value is RepairStatus {
  return (repairStatuses as readonly string[]).includes(value);
}

const nextRepairStatus: Record<RepairStatus, readonly RepairStatus[]> = {
  submitted: ["reviewing", "cancelled"],
  reviewing: ["awaiting-device", "diagnosing", "cancelled"],
  "awaiting-device": ["diagnosing", "cancelled"],
  diagnosing: ["awaiting-approval", "repairing", "cancelled"],
  "awaiting-approval": ["repairing", "cancelled"],
  repairing: ["awaiting-parts", "ready-for-pickup", "cancelled"],
  "awaiting-parts": ["repairing", "ready-for-pickup", "cancelled"],
  "ready-for-pickup": ["completed", "cancelled"],
  completed: [],
  cancelled: [],
};

export function allowedRepairTransitions(from: RepairStatus) {
  return nextRepairStatus[from];
}

export function canTransitionRepair(from: RepairStatus, to: RepairStatus) {
  return allowedRepairTransitions(from).includes(to);
}

export function customerRepairStepIndex(status: RepairStatus) {
  if (status === "cancelled") return -1;
  if (status === "awaiting-device") return customerRepairSteps.indexOf("reviewing");
  if (status === "awaiting-approval") return customerRepairSteps.indexOf("diagnosing");
  if (status === "awaiting-parts") return customerRepairSteps.indexOf("repairing");
  return customerRepairSteps.indexOf(status as (typeof customerRepairSteps)[number]);
}

export const REPAIR_NUMBER_PATTERN = /^TT-R-\d{4}-\d{6}$/;

export function isRepairNumber(value: string) {
  return REPAIR_NUMBER_PATTERN.test(value);
}
