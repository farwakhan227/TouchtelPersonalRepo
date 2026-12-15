import { RegisterForm } from "@/components/account/register-form";
import { safeCustomerPath } from "@/lib/customer/paths";
import { SiteFooter } from "@/components/site/site-footer";
import { SiteHeader } from "@/components/site/site-header";
import { getCurrentCustomer } from "@/lib/server/customer-auth";
import { noIndexMetadata } from "@/lib/seo";
import type { Metadata } from "next";
import { redirect } from "next/navigation";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Create account | TouchTel", ...noIndexMetadata };

export default async function RegisterPage({ searchParams }: { searchParams: Promise<{ next?: string; email?: string }> }) {
  if (await getCurrentCustomer()) redirect("/account");
  const query = await searchParams;
  const next = safeCustomerPath(query.next);
  const defaultEmail = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(query.email ?? "") ? query.email ?? "" : "";

  return (
    <>
      <SiteHeader active="Account" />
      <main id="main" className="container">
        <section className="auth-page">
          <div className="auth-card">
            <p className="commerce-eyebrow">YOUR ACCOUNT</p>
            <h1>Create an account</h1>
            <p className="auth-lead">Save your details and see your orders in one place.</p>
            <RegisterForm next={next} defaultEmail={defaultEmail} />
            <p className="auth-divider">or</p>
            <a className="button auth-google" href={"/api/customer/google?next=" + encodeURIComponent(next)}>Continue with Google</a>
            <p className="auth-switch">Already have an account? <a href={"/login?next=" + encodeURIComponent(next)}>Log in</a></p>
          </div>
        </section>
      </main>
      <SiteFooter />
    </>
  );
}
