import { ResendCodeButton } from "@/components/admin/resend-code-button";
import { ADMIN_LOGIN_CHALLENGE_COOKIE, pendingLoginInfo } from "@/lib/server/admin/login-code";
import { redirectToPublicPage } from "@/lib/server/admin/redirect";
import { noIndexMetadata } from "@/lib/seo";
import type { Metadata } from "next";
import { cookies } from "next/headers";
import "../../admin.css";

export const dynamic = "force-dynamic";

export const metadata: Metadata = { title: "Enter sign-in code", ...noIndexMetadata };

const ERROR_MESSAGES: Record<string, string> = {
  invalid: "That code is not correct. Try again.",
  "too-many": "Too many incorrect codes. Go back and sign in again to get a new one.",
  cooldown: "A code was just sent. Wait a few seconds before requesting another.",
  limited: "Too many attempts. Try again later.",
  unavailable: "The code could not be checked or sent right now. Try again.",
};

const NOTICES: Record<string, string> = {
  resent: "A new code has been sent.",
};

export default async function AdminLoginVerifyPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string; notice?: string }>;
}) {
  const params = await searchParams;
  const token = (await cookies()).get(ADMIN_LOGIN_CHALLENGE_COOKIE)?.value ?? "";
  const pending = await pendingLoginInfo(token);
  if (!pending) redirectToPublicPage("/admin/login?error=code-expired");

  const errorMessage = params.error ? ERROR_MESSAGES[params.error] : undefined;
  const notice = params.notice ? NOTICES[params.notice] : undefined;

  return (
    <main className="admin-login">
      <form className="admin-card" action="/api/admin/login/verify" method="post">
        <div>
          <h1>Enter your code</h1>
          <p>We sent a 4-digit code to {pending?.email}. It expires in 10 minutes.</p>
        </div>
        {notice ? <p className="admin-note admin-note-red" role="status">{notice}</p> : null}
        {errorMessage ? <p className="admin-error" role="alert">{errorMessage}</p> : null}
        <label>
          Code
          <input name="code" type="text" inputMode="numeric" pattern="[0-9]{4}" maxLength={4} autoComplete="one-time-code" autoFocus required />
        </label>
        <button type="submit">Verify and sign in</button>
        <ResendCodeButton waitSeconds={pending?.waitSeconds ?? 0} />
        <a href="/admin/login">Back to sign in</a>
      </form>
    </main>
  );
}
