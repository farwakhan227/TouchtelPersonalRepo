import { requireAdminCapability } from "@/lib/server/admin/access";

export const dynamic = "force-dynamic";

export default async function RepairsLayout({ children }: { children: React.ReactNode }) {
  await requireAdminCapability("repairs");
  return children;
}
