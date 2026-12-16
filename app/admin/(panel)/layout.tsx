import { AdminSessionGuard } from "@/components/admin/session-guard";
import { AdminShell } from "@/components/admin/admin-shell";
import { redirectToPublicPage } from "@/lib/server/admin/redirect";
import { getCurrentAdmin } from "@/lib/server/admin-auth";
import { noIndexMetadata } from "@/lib/seo";
import type { Metadata } from "next";
import "../admin.css";
import "../invoice-print.css";

export const dynamic = "force-dynamic";

export const metadata: Metadata = { title: "Admin", ...noIndexMetadata };

export default async function AdminPanelLayout({ children }: { children: React.ReactNode }) {
  const admin = await getCurrentAdmin();
  if (!admin) redirectToPublicPage("/admin/login");

  return (
    <>
      <AdminSessionGuard />
      <AdminShell admin={admin}>{children}</AdminShell>
    </>
  );
}
