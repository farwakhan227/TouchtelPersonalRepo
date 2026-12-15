"use client";

import { useState, type FormEvent } from "react";

type Step = "request" | "code" | "password" | "done";

async function readBody(response: Response) {
  return (await response.json().catch(() => null)) as { ok?: boolean; status?: string; error?: string; message?: string; previewCode?: string } | null;
}

export function AdminChangePasswordForm({ email, minLength }: { email: string; minLength: number }) {
  const [step, setStep] = useState<Step>("request");
  const [code, setCode] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [previewCode, setPreviewCode] = useState("");
  const [pending, setPending] = useState(false);

  async function sendCode() {
    setPending(true);
    setError("");
    setMessage("");
    setPreviewCode("");
    try {
      const response = await fetch("/api/admin/account/password/otp", { method: "POST" });
      const body = await readBody(response);
      if (body?.status === "sent") {
        setStep("code");
        setMessage(`A 6-digit code was sent to ${email}.`);
      } else if (body?.status === "not-configured" && body.previewCode) {
        setStep("code");
        setPreviewCode(body.previewCode);
        setMessage(body.message || "Email delivery is not configured. Use the local code below.");
      } else {
        setError(body?.message || "That change could not be saved. Try again.");
      }
    } catch {
      setError("That change could not be saved. Try again.");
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
      const response = await fetch("/api/admin/account/password/verify", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ code }),
      });
      const body = await readBody(response);
      if (response.ok && body?.ok) {
        setStep("password");
        setCode("");
        setPreviewCode("");
        setMessage("Email confirmed. Choose a new password.");
      } else {
        setError(body?.message || "That change could not be saved. Try again.");
        if (body?.error === "expired" || body?.error === "too-many") setStep("request");
      }
    } catch {
      setError("That change could not be saved. Try again.");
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
      const response = await fetch("/api/admin/account/password/complete", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ password, confirmPassword }),
      });
      const body = await readBody(response);
      if (response.ok && body?.ok) {
        setPassword("");
        setConfirmPassword("");
        setStep("done");
        setMessage("Your password was changed. Other signed-in devices were signed out.");
      } else {
        setError(body?.message || "That change could not be saved. Try again.");
        if (body?.error === "proof-required") setStep("request");
      }
    } catch {
      setError("That change could not be saved. Try again.");
    } finally {
      setPending(false);
    }
  }

  if (step === "done") {
    return (
      <div>
        <p className="admin-banner" role="status">{message}</p>
      </div>
    );
  }

  return (
    <div>
      {error ? <p className="admin-banner admin-banner-error" role="alert">{error}</p> : null}
      {message ? <p className="admin-banner" role="status">{message}</p> : null}

      {step === "request" ? (
        <button className="admin-primary" type="button" onClick={sendCode} disabled={pending}>
          {pending ? "Sending…" : "Email me a code"}
        </button>
      ) : null}

      {step === "code" ? (
        <form className="admin-form" onSubmit={verifyCode}>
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
          <div className="admin-form-actions">
            <button className="admin-primary" type="submit" disabled={pending || code.length !== 6}>
              {pending ? "Checking…" : "Verify code"}
            </button>
            <button className="admin-quiet" type="button" onClick={sendCode} disabled={pending}>
              Resend code
            </button>
          </div>
        </form>
      ) : null}

      {step === "password" ? (
        <form className="admin-form" onSubmit={savePassword}>
          <label>
            New password
            <input
              name="password"
              type="password"
              autoComplete="new-password"
              required
              minLength={minLength}
              maxLength={200}
              value={password}
              onChange={(event) => setPassword(event.target.value)}
            />
          </label>
          <label>
            Confirm new password
            <input
              name="confirmPassword"
              type="password"
              autoComplete="new-password"
              required
              minLength={minLength}
              maxLength={200}
              value={confirmPassword}
              onChange={(event) => setConfirmPassword(event.target.value)}
            />
          </label>
          <button className="admin-primary" type="submit" disabled={pending}>
            {pending ? "Saving…" : "Change password"}
          </button>
        </form>
      ) : null}
    </div>
  );
}
