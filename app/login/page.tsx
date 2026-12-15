import { LoginForm } from "@/components/account/login-form";
import { safeCustomerPath } from "@/lib/customer/paths";
import { SiteFooter } from "@/components/site/site-footer";
import { SiteHeader } from "@/components/site/site-header";
import { getCurrentCustomer } from "@/lib/server/customer-auth";
import { noIndexMetadata } from "@/lib/seo";
import type { Metadata } from "next";
import { redirect } from "next/navigation";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Login | TouchTel", ...noIndexMetadata };

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ next?: string; email?: string; activated?: string; reset?: string }> }) {
  if (await getCurrentCustomer()) redirect("/account");
  const query = await searchParams;
  const next = safeCustomerPath(query.next);
  const email = (query.email ?? "").trim().slice(0, 180);
  const activated = query.activated === "1";
  const reset = query.reset === "1";

  return (
    <>
      <SiteHeader active="Account" />
      <main id="main" className="container">
        <section className="auth-page">
          <div className="auth-card">
            <p className="commerce-eyebrow">YOUR ACCOUNT</p>
            <h1>Log in</h1>
            {reset ? (
              <p className="account-saved" role="status">Your password was changed. Sign in with this email and your new password.</p>
            ) : activated ? (
              <p className="account-saved" role="status">Your email is verified. Sign in with this email and the password you just set.</p>
            ) : (
              <p className="auth-lead">Use the email and password for your TouchTel account.</p>
            )}
            <LoginForm next={next} defaultEmail={email} />
            <p className="auth-divider">or</p>
            <a className="button auth-google" href={"/api/customer/google?next=" + encodeURIComponent(next)}>Continue with Google</a>
            <p className="auth-switch">New here? <a href={"/register?next=" + encodeURIComponent(next)}>Create an account</a></p>
          </div>
        </section>
      </main>
      <SiteFooter />
    </>
  );
}
