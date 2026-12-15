import { consumeEmailVerification } from "@/lib/server/customers/verification";
import { SiteFooter } from "@/components/site/site-footer";
import { SiteHeader } from "@/components/site/site-header";
import { noIndexMetadata } from "@/lib/seo";
import type { Metadata } from "next";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Verify email | TouchTel", ...noIndexMetadata };

const copy = {
  verified: "Your email has been verified.",
  expired: "This verification link has expired. Request a new one from your account.",
  used: "This verification link has already been used.",
  invalid: "This verification link is not valid.",
};

export default async function VerifyEmailPage({ searchParams }: { searchParams: Promise<{ token?: string }> }) {
  const query = await searchParams;
  const result = await consumeEmailVerification(query.token ?? "");

  return (
    <>
      <SiteHeader active="Account" />
      <main id="main" className="container">
        <section className="auth-page">
          <div className="auth-card">
            <p className="commerce-eyebrow">EMAIL VERIFICATION</p>
            <h1>{result === "verified" ? "Email verified" : "Verification link"}</h1>
            <p className={result === "verified" ? "account-saved" : "auth-error"} role="status">{copy[result]}</p>
            <a className="button" href="/account">Back to account</a>
          </div>
        </section>
      </main>
      <SiteFooter />
    </>
  );
}
