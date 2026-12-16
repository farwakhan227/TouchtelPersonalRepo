import { PasswordField } from "@/components/auth/password-field";
import { getCurrentAdmin } from "@/lib/server/admin-auth";
import { redirectToPublicPage } from "@/lib/server/admin/redirect";
import { noIndexMetadata } from "@/lib/seo";
import type { Metadata } from "next";
import "../admin.css";

export const dynamic = "force-dynamic";

export const metadata: Metadata = { title: "Admin sign in", ...noIndexMetadata };

const ERROR_MESSAGES: Record<string, string> = {
  invalid: "Incorrect email or password.",
  unavailable: "Sign-in is unavailable right now.",
  limited: "Too many attempts. Try again later.",
  "code-expired": "Your sign-in code expired. Sign in again to get a new one.",
  "code-unavailable": "The sign-in code could not be emailed. Try again, or contact the site owner.",
};

const NOTICES: Record<string, string> = {
  reset: "Your password has been reset. Please sign in.",
  "signed-out": "You have been signed out of every administrator session.",
  invited: "Your team account is ready. Please sign in.",
};

function safeAdminNext(value: string | undefined) {
  if (!value?.startsWith("/admin/confirm-email?token=")) return "";
  let token = value.slice("/admin/confirm-email?token=".length);
  try {
    token = decodeURIComponent(token);
  } catch {
    return "";
  }
  if (!/^[A-Za-z0-9_-]{20,200}$/.test(token)) return "";
  return `/admin/confirm-email?token=${encodeURIComponent(token)}`;
}

export default async function AdminLoginPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string; notice?: string; next?: string }>;
}) {
  const params = await searchParams;
  const next = safeAdminNext(params.next);
  const admin = await getCurrentAdmin();
  if (admin) redirectToPublicPage(next || "/admin");

  const errorMessage = params.error ? ERROR_MESSAGES[params.error] : undefined;
  const notice = params.notice ? NOTICES[params.notice] : undefined;

  return (
    <main className="admin-login">
      <form className="admin-card" action="/api/admin/login" method="post">
        <div>
          <h1>Admin sign in</h1>
          <p>Administrator access. This page is not linked from the store.</p>
        </div>
        {notice ? <p className="admin-note">{notice}</p> : null}
        {errorMessage ? (
          <p className="admin-error" role="alert">
            {errorMessage}
          </p>
        ) : null}
        {next ? <input type="hidden" name="next" value={next} /> : null}
        <label>
          Email
          <input name="email" type="email" autoComplete="username" required />
        </label>
        <label>
          Password
          <PasswordField name="password" autoComplete="current-password" required />
        </label>
        <button type="submit">Sign in</button>
        <a href="/admin/forgot-password">Forgot password?</a>
        <a href="/admin/forgot-email">Forgot your login email?</a>
        <a href="/">Back to the store</a>
      </form>
    </main>
  );
}
