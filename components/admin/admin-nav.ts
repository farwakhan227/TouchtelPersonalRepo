import {
  Award,
  ChartColumn,
  LayoutDashboard,
  Newspaper,
  Package,
  Receipt,
  Settings,
  ShoppingBag,
  Store,
  Tags,
  Users,
  Warehouse,
  ClipboardPlus,
  Contact,
  Wrench,
  type LucideIcon,
} from "lucide-react";
import { adminCan, adminNavCapability } from "@/lib/admin/permissions";

export type AdminNavItem = {
  href: string;
  label: string;
  icon: LucideIcon;
};

export type AdminNavSection = {
  label: string;
  items: AdminNavItem[];
};

export const adminNavigation: AdminNavSection[] = [
  {
    label: "Overview",
    items: [{ href: "/admin", label: "Dashboard", icon: LayoutDashboard }, { href: "/admin/stats", label: "Stats", icon: ChartColumn }],
  },
  {
    label: "Catalog",
    items: [
      { href: "/admin/products", label: "Products", icon: Package },
      { href: "/admin/categories", label: "Categories", icon: Tags },
      { href: "/admin/brands", label: "Brands", icon: Award },
      { href: "/admin/vouchers", label: "Vouchers", icon: Tags },
      { href: "/admin/inventory", label: "Inventory", icon: Warehouse },
    ],
  },
  {
    label: "Management",
    items: [
      { href: "/admin/sales", label: "In-Store Sale", icon: Store },
      { href: "/admin/orders", label: "Orders", icon: ShoppingBag },
      { href: "/admin/customers", label: "Customers", icon: Contact },
      { href: "/admin/expenses", label: "Expenses", icon: Receipt },
      { href: "/admin/repairs/new", label: "Create Repair", icon: ClipboardPlus },
      { href: "/admin/repairs", label: "Repair", icon: Wrench },
      { href: "/admin/blog", label: "Blog", icon: Newspaper },
    ],
  },
  {
    label: "System",
    items: [
      { href: "/admin/team", label: "Team", icon: Users },
      { href: "/admin/settings", label: "Account", icon: Settings },
    ],
  },
];

export function adminNavigationForRole(role: string) {
  return adminNavigation
    .map((section) => ({
      ...section,
      items: section.items.filter((item) => {
        const capability = adminNavCapability(item.href);
        return capability ? adminCan(role, capability) : false;
      }),
    }))
    .filter((section) => section.items.length > 0);
}

export function adminPageTitle(pathname: string) {
  for (const section of adminNavigation) {
    for (const item of section.items) {
      const active = item.href === "/admin" ? pathname === "/admin" : pathname === item.href || pathname.startsWith(`${item.href}/`);
      if (active) return item.label;
    }
  }
  return "Admin";
}
