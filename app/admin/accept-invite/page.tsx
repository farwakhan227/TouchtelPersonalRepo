import { ADMIN_MIN_PASSWORD_LENGTH } from "@/lib/server/admin/account";
import { previewTeamInvitation } from "@/lib/server/admin/team";
import type { Metadata } from "next";
import "../admin.css";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Team invitation" };

const ERRORS: Record<string, string> = {
  "password-rules": `Use at least ${ADMIN_MIN_PASSWORD_LENGTH} characters.`,
  "password-mismatch": "The passwords do not match.",
  "token-invalid": "This invitation link is not valid.",
  "token-expired": "This invitation has expired. Ask the store owner to send a new one.",
  "token-used": "This invitation has already been used.",
  "token-revoked": "This invitation has been revoked.",
  "email-taken": "An administrator already uses this email.",
  limited: "Too many attempts. Try again later.",
  unavailable: "The invitation could not be accepted. Try again.",
};

const ROLES: Record<string, string> = {
  admin: "Admin",
  staff: "Staff",
};

function safeToken(value: string | undefined) {
  if (!value || !/^[A-Za-z0-9_-]{20,200}$/.test(value)) return "";
  return value;
}

export default async function AcceptInvitePage({
  searchParams,
}: {
  searchParams: Promise<{ token?: string; error?: string }>;
}) {
  const params = await searchParams;
  const token = safeToken(params.token);
  const preview = token ? await previewTeamInvitation(token) : { error: "token-invalid" as const };
  const code = params.error ?? ("error" in preview ? preview.error : "") ?? "";
  const error = code ? ERRORS[code] ?? ERRORS.unavailable : undefined;
  const invite = "invite" in preview ? preview.invite : null;

  return (
    <main className="admin-login">
      <form className="admin-card" method="post" action="/api/admin/accept-invite">
        <div>
          <h1>TouchTel Team Invitation</h1>
          {invite ? (
            <p>Choose a password for this {ROLES[invite.role] ?? "team"} account. You will sign in separately after this step.</p>
          ) : (
            <p>This invitation cannot be used.</p>
          )}
        </div>
        {error ? <p className="admin-error" role="alert">{error}</p> : null}
        {invite ? (
          <dl className="payment-details">
            <dt>Name</dt>
            <dd>{invite.name}</dd>
            <dt>Email</dt>
            <dd>{invite.email}</dd>
            <dt>Role</dt>
            <dd>{ROLES[invite.role] ?? "Staff"}</dd>
          </dl>
        ) : null}
        {token && invite ? <input type="hidden" name="token" value={token} /> : null}
        <label>
          Password
          <input name="password" type="password" required minLength={ADMIN_MIN_PASSWORD_LENGTH} maxLength={200} autoComplete="new-password" disabled={!invite} />
        </label>
        <label>
          Confirm password
          <input name="confirmPassword" type="password" required minLength={ADMIN_MIN_PASSWORD_LENGTH} maxLength={200} autoComplete="new-password" disabled={!invite} />
        </label>
        <button type="submit" disabled={!invite}>Create account</button>
        <a href="/admin/login">Back to sign in</a>
      </form>
    </main>
  );
}
