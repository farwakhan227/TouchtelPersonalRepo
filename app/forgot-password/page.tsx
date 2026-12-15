import { ForgotPasswordForm } from "@/components/account/forgot-password-form";
import { SiteFooter } from "@/components/site/site-footer";
import { SiteHeader } from "@/components/site/site-header";
import { noIndexMetadata } from "@/lib/seo";
import type { Metadata } from "next";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Forgot password | TouchTel", ...noIndexMetadata };

export default async function ForgotPasswordPage({ searchParams }: { searchParams: Promise<{ email?: string }> }) {
  const query = await searchParams;
  const email = (query.email ?? "").trim().slice(0, 180);

  return (
    <>
      <SiteHeader active="Account" />
      <main id="main" className="container">
        <section className="auth-page">
          <div className="auth-card">
            <p className="commerce-eyebrow">YOUR ACCOUNT</p>
            <h1>Forgot password</h1>
            <p className="auth-lead">Enter your email. We will send a 6-digit code. After the code is confirmed, you can choose a new password and sign in.</p>
            <ForgotPasswordForm defaultEmail={email} />
            <p className="auth-switch"><a href="/login">Back to sign in</a></p>
          </div>
        </section>
      </main>
      <SiteFooter />
    </>
  );
}
