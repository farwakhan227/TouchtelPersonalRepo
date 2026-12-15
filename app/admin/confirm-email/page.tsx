import { getCurrentAdmin } from "@/lib/server/admin-auth";
import { redirectToPublicPage } from "@/lib/server/admin/redirect";
import type { Metadata } from "next";
import "../admin.css";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Confirm admin email" };

const ERRORS: Record<string, string> = {
  "token-invalid": "This confirmation link is not valid.",
  "token-expired": "This confirmation link has expired. Request a new one from Account.",
  "token-used": "This confirmation link has already been used.",
  "email-taken": "That email is already used by another administrator.",
  limited: "Too many attempts. Try again later.",
  unavailable: "The email could not be confirmed. Try again.",
};

function safeToken(value: string | undefined) {
  if (!value || !/^[A-Za-z0-9_-]{20,200}$/.test(value)) return "";
  return value;
}

export default async function ConfirmAdminEmailPage({
  searchParams,
}: {
  searchParams: Promise<{ token?: string; error?: string }>;
}) {
  const params = await searchParams;
  const token = safeToken(params.token);
  const admin = await getCurrentAdmin();
  if (!admin) {
    const next = token ? `/admin/confirm-email?token=${encodeURIComponent(token)}` : "/admin/confirm-email";
    redirectToPublicPage(`/admin/login?next=${encodeURIComponent(next)}`);
  }
  const error = params.error ? ERRORS[params.error] ?? ERRORS.unavailable : undefined;
  return (
    <main className="admin-login">
      <form className="admin-card" method="post" action="/api/admin/confirm-email">
        <div>
          <h1>Confirm login email</h1>
          <p>Confirm the new login email for {admin.name}. The address was sent to that inbox and is not shown here.</p>
        </div>
        {error ? <p className="admin-error" role="alert">{error}</p> : null}
        {token ? <input type="hidden" name="token" value={token} /> : <p className="admin-error">This confirmation link is not valid.</p>}
        <button type="submit" disabled={!token}>Confirm email change</button>
        <a href="/admin/settings">Back to account</a>
      </form>
    </main>
  );
}
