import { SiteFooter } from "@/components/site/site-footer";
import { SiteHeader } from "@/components/site/site-header";
import { getCurrentCustomer } from "@/lib/server/customer-auth";
import { noIndexMetadata } from "@/lib/seo";
import type { Metadata } from "next";
import { redirect } from "next/navigation";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Account | TouchTel", ...noIndexMetadata };

export default async function AccountLayout({ children }: { children: React.ReactNode }) {
  const customer = await getCurrentCustomer();
  if (!customer) redirect("/login");

  return (
    <>
      <SiteHeader active="Account" />
      <main id="main" className="container account-shell">
        <div className="account-layout">
          <nav className="account-nav" aria-label="Account">
            <a href="/account">My Account</a>
            <a href="/account/orders">My Orders</a>
            <a href="/account/repairs">My Repair</a>
            <a href="/account/settings">Settings</a>
            <form action="/api/customer/logout" method="post">
              <button type="submit">Logout</button>
            </form>
          </nav>
          <div className="account-panel">{children}</div>
        </div>
      </main>
      <SiteFooter />
    </>
  );
}
