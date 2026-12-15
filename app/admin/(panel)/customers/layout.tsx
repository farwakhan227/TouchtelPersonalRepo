import { requireAdminCapability } from "@/lib/server/admin/access";

export const dynamic = "force-dynamic";

export default async function CustomersLayout({ children }: { children: React.ReactNode }) {
  await requireAdminCapability("orders");
  return children;
}
