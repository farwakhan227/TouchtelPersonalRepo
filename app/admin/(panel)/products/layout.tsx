import { requireAdminCapability } from "@/lib/server/admin/access";

export const dynamic = "force-dynamic";

export default async function ProductsLayout({ children }: { children: React.ReactNode }) {
  await requireAdminCapability("catalog");
  return children;
}
