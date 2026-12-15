"use client";

import { useState, type FormEvent } from "react";
import { PasswordField } from "@/components/auth/password-field";
import { customerErrorMessage } from "@/lib/customer/messages";

export function LoginForm({ next, defaultEmail = "" }: { next: string; defaultEmail?: string }) {
  const [email, setEmail] = useState(defaultEmail);
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [unknownEmail, setUnknownEmail] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setUnknownEmail(false);
    setSubmitting(true);
    try {
      const response = await fetch("/api/customer/login", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ email, password }),
      });
      const body = (await response.json().catch(() => null)) as { ok?: boolean; error?: string; message?: string } | null;
      if (body?.error === "unknown-email") {
        setUnknownEmail(true);
        setSubmitting(false);
        return;
      }
      if (!response.ok || !body?.ok) {
        setError(body?.message || customerErrorMessage(body?.error));
        setPassword("");
        setSubmitting(false);
        return;
      }
      window.location.assign(next || "/account");
    } catch {
      setError(customerErrorMessage("unavailable"));
      setSubmitting(false);
    }
  }

  const registerHref = "/register?email=" + encodeURIComponent(email) + "&next=" + encodeURIComponent(next || "/account");

  return (
    <>
      <form className="auth-fields" onSubmit={onSubmit}>
        {error ? <p className="auth-error" role="alert">{error}</p> : null}
        <label>
          Email
          <input name="email" type="email" autoComplete="email" required maxLength={180} value={email} onChange={(event) => setEmail(event.target.value)} />
        </label>
        <label>
          Password
          <PasswordField name="password" autoComplete="current-password" required maxLength={200} value={password} onChange={(event) => setPassword(event.target.value)} />
        </label>
        <a href={"/forgot-password?email=" + encodeURIComponent(email.trim())}>Forgot password?</a>
        <button className="button" type="submit" disabled={submitting}>{submitting ? "Signing in…" : "Login"}</button>
      </form>
      {unknownEmail ? (
        <dialog className="auth-dialog" open>
          <p>No account was found with this email. Please create an account first.</p>
          <a className="button" href={registerHref}>Create account</a>
          <button type="button" onClick={() => setUnknownEmail(false)}>Close</button>
        </dialog>
      ) : null}
    </>
  );
}
