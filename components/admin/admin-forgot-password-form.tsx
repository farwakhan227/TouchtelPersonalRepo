"use client";

import { useState, type FormEvent } from "react";

type Step = "email" | "code" | "password";

async function readBody(response: Response) {
  return (await response.json().catch(() => null)) as { ok?: boolean; status?: string; error?: string; message?: string; previewCode?: string; email?: string } | null;
}

export function AdminForgotPasswordForm({ minLength }: { minLength: number }) {
  const [step, setStep] = useState<Step>("email");
  const [email, setEmail] = useState("");
  const [code, setCode] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [previewCode, setPreviewCode] = useState("");
  const [pending, setPending] = useState(false);

  async function sendCode(event?: FormEvent<HTMLFormElement>) {
    event?.preventDefault();
    setPending(true);
    setError("");
    setMessage("");
    setPreviewCode("");
    try {
      const response = await fetch("/api/admin/forgot-password", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ email }),
      });
      const body = await readBody(response);
      if (body?.status === "sent") {
        setStep("code");
        setMessage(`A 6-digit code was sent to ${email}.`);
      } else if (body?.status === "not-configured" && body.previewCode) {
        setStep("code");
        setPreviewCode(body.previewCode);
        setMessage(body.message || "Email delivery is not configured. Use the local code below.");
      } else {
        setError(body?.message || "That code could not be sent. Try again.");
      }
    } catch {
      setError("That code could not be sent. Try again.");
    } finally {
      setPending(false);
    }
  }

  async function verifyCode(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setPending(true);
    setError("");
    setMessage("");
    try {
      const response = await fetch("/api/admin/forgot-password/verify", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ email, code }),
      });
      const body = await readBody(response);
      if (response.ok && body?.ok) {
        setStep("password");
        setCode("");
        setPreviewCode("");
        setMessage("Code confirmed. Choose a new password.");
      } else {
        setError(body?.message || "That code is not correct. Try again.");
        if (body?.error === "expired" || body?.error === "too-many") setStep("email");
      }
    } catch {
      setError("That code is not correct. Try again.");
    } finally {
      setPending(false);
    }
  }

  async function savePassword(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setPending(true);
    setError("");
    setMessage("");
    try {
      const response = await fetch("/api/admin/forgot-password/complete", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ password, confirmPassword }),
      });
      const body = await readBody(response);
      if (response.ok && body?.ok) {
        window.location.assign("/admin/login?notice=reset");
        return;
      }
      setError(body?.message || "That change could not be saved. Try again.");
      if (body?.error === "proof-required") setStep("email");
      setPending(false);
    } catch {
      setError("That change could not be saved. Try again.");
      setPending(false);
    }
  }

  return (
    <>
      {error ? <p className="admin-error" role="alert">{error}</p> : null}
      {message ? <p className="admin-note" role="status">{message}</p> : null}

      {step === "email" ? (
        <form onSubmit={sendCode}>
          <label>
            Email
            <input name="email" type="email" autoComplete="username" required maxLength={180} value={email} onChange={(event) => setEmail(event.target.value)} />
          </label>
          <button type="submit" disabled={pending}>{pending ? "Sending…" : "Send code"}</button>
        </form>
      ) : null}

      {step === "code" ? (
        <form onSubmit={verifyCode}>
          <label>
            Email code
            <input
              className="admin-otp-input"
              name="code"
              inputMode="numeric"
              autoComplete="one-time-code"
              pattern="\d{6}"
              minLength={6}
              maxLength={6}
              required
              value={code}
              onChange={(event) => setCode(event.target.value.replace(/\D/g, "").slice(0, 6))}
            />
          </label>
          {previewCode ? <p>Local test code: <strong>{previewCode}</strong></p> : null}
          <button type="submit" disabled={pending || code.length !== 6}>{pending ? "Checking…" : "Verify code"}</button>
          <button type="button" onClick={() => sendCode()} disabled={pending}>Resend code</button>
        </form>
      ) : null}

      {step === "password" ? (
        <form onSubmit={savePassword}>
          <label>
            New password
            <input name="password" type="password" autoComplete="new-password" required minLength={minLength} maxLength={200} value={password} onChange={(event) => setPassword(event.target.value)} />
          </label>
          <label>
            Confirm password
            <input name="confirmPassword" type="password" autoComplete="new-password" required minLength={minLength} maxLength={200} value={confirmPassword} onChange={(event) => setConfirmPassword(event.target.value)} />
          </label>
          <button type="submit" disabled={pending}>{pending ? "Saving…" : "Change password"}</button>
        </form>
      ) : null}
    </>
  );
}
