import { ADMIN_MIN_PASSWORD_LENGTH } from "@/lib/server/admin/account";
import type { Metadata } from "next";
import "../admin.css";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Reset admin password" };

const ERRORS: Record<string, string> = {
  "password-rules": `Use at least ${ADMIN_MIN_PASSWORD_LENGTH} characters.`,
  "password-mismatch": "The new passwords do not match.",
  "token-invalid": "This reset link is not valid. Request a new one.",
  "token-expired": "This reset link has expired. Request a new one.",
  "token-used": "This reset link has already been used. Request a new one.",
  limited: "Too many attempts. Try again later.",
  unavailable: "The password could not be reset. Try again.",
};

function safeToken(value: string | undefined) {
  if (!value || !/^[A-Za-z0-9_-]{20,200}$/.test(value)) return "";
  return value;
}

export default async function ResetAdminPasswordPage({
  searchParams,
}: {
  searchParams: Promise<{ token?: string; error?: string }>;
}) {
  const params = await searchParams;
  const token = safeToken(params.token);
  const error = params.error ? ERRORS[params.error] ?? ERRORS.unavailable : undefined;
  return (
    <main className="admin-login">
      <form className="admin-card" action="/api/admin/reset-password" method="post">
        <div>
          <h1>Reset password</h1>
          <p>Choose a new administrator password. Use at least {ADMIN_MIN_PASSWORD_LENGTH} characters.</p>
        </div>
        {error ? <p className="admin-error" role="alert">{error}</p> : null}
        {token ? <input type="hidden" name="token" value={token} /> : error ? null : <p className="admin-error" role="alert">This reset link is not valid. Request a new one.</p>}
        <label>
          New password
          <input name="newPassword" type="password" required minLength={ADMIN_MIN_PASSWORD_LENGTH} maxLength={200} autoComplete="new-password" />
        </label>
        <label>
          Confirm password
          <input name="confirmPassword" type="password" required minLength={ADMIN_MIN_PASSWORD_LENGTH} maxLength={200} autoComplete="new-password" />
        </label>
        <button type="submit" disabled={!token}>Reset password</button>
        <a href="/admin/forgot-password">Request a code</a>
      </form>
    </main>
  );
}
