import type { AdminRole } from "@/db/schema";

export const adminCapabilities = [
  "dashboard",
  "catalog",
  "inventory",
  "orders",
  "payments",
  "repairs",
  "blog",
  "account",
  "team",
] as const;

export type AdminCapability = (typeof adminCapabilities)[number];

const ROLE_CAPABILITIES: Record<AdminRole, readonly AdminCapability[]> = {
  // Owner: full access, including Team management.
  owner: adminCapabilities,
  // Admin: all features except Team management.
  admin: ["dashboard", "catalog", "inventory", "orders", "payments", "repairs", "blog", "account"],
  // Staff: operational access only (sales/orders/customers/repairs/products/inventory/account).
  // No Team, Stats/Expenses, or Blog.
  staff: ["dashboard", "catalog", "inventory", "orders", "repairs", "account"],
};

const ROLES = new Set<AdminRole>(["owner", "admin", "staff"]);

export function isAdminRole(role: string): role is AdminRole {
  return ROLES.has(role as AdminRole);
}

export function adminCan(role: string, capability: AdminCapability) {
  if (!isAdminRole(role)) return false;
  return ROLE_CAPABILITIES[role].includes(capability);
}

export function canManageTeam(role: string) {
  return adminCan(role, "team");
}

export function canManageCatalog(role: string) {
  return adminCan(role, "catalog");
}

export function canManageOrders(role: string) {
  return adminCan(role, "orders");
}

export function canManagePayments(role: string) {
  return adminCan(role, "payments");
}

export function canAssignRepairs(role: string) {
  return role === "owner" || role === "admin";
}

/** Owner/admin can rewrite sale/repair details including the original order date. */
export function canEditOrderDetails(role: string) {
  return role === "owner" || role === "admin";
}

export function canUpdateRepair(role: string, actorId: string, assignedAdminId: string | null) {
  if (canAssignRepairs(role)) return true;
  return role === "staff" && Boolean(assignedAdminId) && assignedAdminId === actorId;
}

const NAV_CAPABILITY: Record<string, AdminCapability> = {
  "/admin": "dashboard",
  "/admin/stats": "payments",
  "/admin/products": "catalog",
  "/admin/categories": "catalog",
  "/admin/brands": "catalog",
  "/admin/vouchers": "catalog",
  "/admin/inventory": "inventory",
  "/admin/sales": "orders",
  "/admin/orders": "orders",
  "/admin/customers": "orders",
  "/admin/expenses": "payments",
  "/admin/repairs/new": "repairs",
  "/admin/repairs": "repairs",
  "/admin/blog": "blog",
  "/admin/settings": "account",
  "/admin/team": "team",
};

export function adminNavCapability(href: string) {
  return NAV_CAPABILITY[href] ?? null;
}

export function adminPathCapability(pathname: string): AdminCapability | null {
  if (pathname === "/admin") return "dashboard";
  const match = Object.entries(NAV_CAPABILITY).find(([href]) => href !== "/admin" && (pathname === href || pathname.startsWith(`${href}/`)));
  return match ? match[1] : null;
}
