"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { normalizeCanadianPhone } from "@/lib/address/canada";
import { customerErrorMessage } from "@/lib/customer/messages";
import { MIN_PASSWORD_LENGTH } from "@/lib/customer/password";

export function RegisterForm({ next, defaultEmail = "" }: { next: string; defaultEmail?: string }) {
  const confirmRef = useRef<HTMLInputElement>(null);
  const [name, setName] = useState("");
  const [email, setEmail] = useState(defaultEmail);
  const [phone, setPhone] = useState("");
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
    if (!normalizeCanadianPhone(phone)) {
      setError(customerErrorMessage("invalid-phone"));
      return;
    }
    setMismatch(false);
    setSubmitting(true);
    try {
      const response = await fetch("/api/customer/register", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ name, email, phone, password, confirmPassword }),
      });
      const body = (await response.json().catch(() => null)) as { ok?: boolean; error?: string; message?: string } | null;
      if (!response.ok || !body?.ok) {
        setError(body?.message || customerErrorMessage(body?.error));
        setSubmitting(false);
        return;
      }
      window.location.assign(next || "/account");
    } catch {
      setError(customerErrorMessage("unavailable"));
      setSubmitting(false);
    }
  }

  return (
    <form className="auth-fields" onSubmit={onSubmit}>
      {error ? <p className="auth-error" role="alert">{error}</p> : null}
      <label>
        Name
        <input name="name" autoComplete="name" required minLength={2} maxLength={120} value={name} onChange={(event) => setName(event.target.value)} />
      </label>
      <label>
        Email
        <input name="email" type="email" autoComplete="email" required maxLength={180} value={email} onChange={(event) => setEmail(event.target.value)} />
      </label>
      <label>
        Phone
        <input name="phone" type="tel" autoComplete="tel" required maxLength={40} placeholder="416-555-0199" value={phone} onChange={(event) => setPhone(event.target.value)} />
      </label>
      <label>
        Password
        <input name="password" type="password" autoComplete="new-password" required minLength={MIN_PASSWORD_LENGTH} maxLength={200} value={password} onChange={(event) => setPassword(event.target.value)} />
      </label>
      <label>
        Confirm password
        <input ref={confirmRef} name="confirmPassword" type="password" autoComplete="new-password" required minLength={MIN_PASSWORD_LENGTH} maxLength={200} aria-invalid={mismatch} value={confirmPassword} onChange={(event) => { setConfirmPassword(event.target.value); setMismatch(false); }} />
        {mismatch ? <span className="field-error">Passwords do not match.</span> : null}
      </label>
      <button className="button" type="submit" disabled={submitting}>{submitting ? "Creating account…" : "Create account"}</button>
    </form>
  );
}
