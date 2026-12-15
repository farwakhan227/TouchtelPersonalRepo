import { requireAdminCapability } from "@/lib/server/admin/access";

export const dynamic = "force-dynamic";

export default async function TeamLayout({ children }: { children: React.ReactNode }) {
  await requireAdminCapability("team");
  return children;
}
