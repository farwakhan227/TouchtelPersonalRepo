import { adminRecoveryEmail } from "@/lib/server/admin/account";
import type { Metadata } from "next";
import "../admin.css";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Forgot admin email" };

const RESULTS: Record<string, string> = {
  sent: "If recovery is configured, the login details were sent to the trusted recovery address.",
  limited: "Please wait before requesting recovery again.",
  unconfigured: "Contact the store owner or system administrator to recover administrator access.",
  "email-unavailable": "Recovery email could not be sent. Contact the store owner or system administrator.",
};

export default async function ForgotAdminEmailPage({
  searchParams,
}: {
  searchParams: Promise<{ result?: string }>;
}) {
  const params = await searchParams;
  const recovery = Boolean(adminRecoveryEmail());
  const result = params.result ? RESULTS[params.result] : undefined;
  return (
    <main className="admin-login">
      <div className="admin-card">
        <div>
          <h1>Forgot your login email?</h1>
          <p>Contact the store owner or system administrator to recover administrator access.</p>
        </div>
        {result ? <p className="admin-note">{result}</p> : null}
        {recovery ? (
          <form action="/api/admin/recover-email" method="post">
            <p>You can also ask the configured recovery contact. The message goes only to that address.</p>
            <button type="submit">Email the recovery contact</button>
          </form>
        ) : null}
        <a href="/admin/login">Back to sign in</a>
      </div>
    </main>
  );
}
