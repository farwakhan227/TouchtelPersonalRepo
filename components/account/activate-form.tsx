"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { customerErrorMessage } from "@/lib/customer/messages";
import { MIN_PASSWORD_LENGTH } from "@/lib/customer/password";

export function ActivateAccountForm({ token, email }: { token: string; email: string }) {
  const confirmRef = useRef<HTMLInputElement>(null);
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [mismatch, setMismatch] = useState(false);
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (mismatch) confirmRef.current?.focus();
  }, [mismatch]);

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    if (password !== confirmPassword) {
      setPassword("");
      setConfirmPassword("");
      setMismatch(true);
      return;
    }
    if (password.length < MIN_PASSWORD_LENGTH) {
      setMismatch(false);
      setError(customerErrorMessage("invalid-password"));
      return;
    }
    setMismatch(false);
    setSubmitting(true);
    try {
      const response = await fetch("/api/customer/activate", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ token, password, confirmPassword }),
      });
      const body = (await response.json().catch(() => null)) as { ok?: boolean; email?: string; error?: string; message?: string } | null;
      if (!response.ok || !body?.ok) {
        setError(body?.message || customerErrorMessage(body?.error));
        setSubmitting(false);
        return;
      }
      const loginEmail = body.email || email;
      window.location.assign("/login?email=" + encodeURIComponent(loginEmail) + "&activated=1");
    } catch {
      setError(customerErrorMessage("unavailable"));
      setSubmitting(false);
    }
  }

  return (
    <form className="auth-fields" onSubmit={onSubmit}>
      <p className="account-saved" role="status">Your email is verified. Choose a password, then sign in.</p>
      {error ? <p className="auth-error" role="alert">{error}</p> : null}
      <label>
        Email
        <input name="email" type="email" autoComplete="email" value={email} readOnly />
      </label>
      <label>
        New password
        <input name="password" type="password" autoComplete="new-password" required minLength={MIN_PASSWORD_LENGTH} maxLength={200} value={password} onChange={(event) => setPassword(event.target.value)} />
      </label>
      <label>
        Confirm password
        <input ref={confirmRef} name="confirmPassword" type="password" autoComplete="new-password" required minLength={MIN_PASSWORD_LENGTH} maxLength={200} aria-invalid={mismatch} value={confirmPassword} onChange={(event) => { setConfirmPassword(event.target.value); setMismatch(false); }} />
        {mismatch ? <span className="field-error">Passwords do not match.</span> : null}
      </label>
      <button className="button" type="submit" disabled={submitting}>{submitting ? "Saving password…" : "Set password"}</button>
    </form>
  );
}
