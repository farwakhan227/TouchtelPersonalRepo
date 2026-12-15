import { ActivateAccountForm } from "@/components/account/activate-form";
import { SiteFooter } from "@/components/site/site-footer";
import { SiteHeader } from "@/components/site/site-header";
import { previewGuestAccountLink } from "@/lib/server/customers/guest-account-link";
import type { Metadata } from "next";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Verify email | TouchTel" };

export default async function ActivateAccountPage({ searchParams }: { searchParams: Promise<{ token?: string }> }) {
  const query = await searchParams;
  const result = await previewGuestAccountLink(query.token ?? "");
  const ready = result.status === "ready";
  const message = result.status === "expired"
    ? "This link has expired."
    : result.status === "used"
      ? "This link has already been used."
      : "This link is not valid.";

  return (
    <>
      <SiteHeader active="Account" />
      <main id="main" className="container">
        <section className="auth-page">
          <div className="auth-card">
            <p className="commerce-eyebrow">EMAIL VERIFICATION</p>
            <h1>{ready ? "Set your password" : "Verification link"}</h1>
            {ready ? (
              <ActivateAccountForm token={query.token ?? ""} email={result.email} />
            ) : (
              <>
                <p className="auth-error" role="status">{message}</p>
                <a className="button" href="/login">Sign in</a>
              </>
            )}
          </div>
        </section>
      </main>
      <SiteFooter />
    </>
  );
}
