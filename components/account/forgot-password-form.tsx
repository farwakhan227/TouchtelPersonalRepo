"use client";

import { useState, type FormEvent } from "react";
import { customerErrorMessage } from "@/lib/customer/messages";
import { MIN_PASSWORD_LENGTH } from "@/lib/customer/password";

type Step = "email" | "code" | "password";

async function readBody(response: Response) {
  return (await response.json().catch(() => null)) as { ok?: boolean; status?: string; error?: string; message?: string; previewCode?: string; email?: string } | null;
}

export function ForgotPasswordForm({ defaultEmail = "" }: { defaultEmail?: string }) {
  const [step, setStep] = useState<Step>("email");
  const [email, setEmail] = useState(defaultEmail);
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
      const response = await fetch("/api/customer/forgot-password", {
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
        setError(body?.message || customerErrorMessage(body?.error));
      }
    } catch {
      setError(customerErrorMessage("unavailable"));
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
      const response = await fetch("/api/customer/forgot-password/verify", {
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
        setError(body?.message || customerErrorMessage(body?.error));
        if (body?.error === "expired" || body?.error === "too-many") setStep("email");
      }
    } catch {
      setError(customerErrorMessage("unavailable"));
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
      const response = await fetch("/api/customer/forgot-password/complete", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ password, confirmPassword }),
      });
      const body = await readBody(response);
      if (response.ok && body?.ok) {
        const loginEmail = body.email || email;
        window.location.assign("/login?email=" + encodeURIComponent(loginEmail) + "&reset=1");
        return;
      }
      setError(body?.message || customerErrorMessage(body?.error));
      if (body?.error === "proof-required") setStep("email");
      setPending(false);
    } catch {
      setError(customerErrorMessage("unavailable"));
      setPending(false);
    }
  }

  return (
    <div className="password-settings">
      {error ? <p className="auth-error" role="alert">{error}</p> : null}
      {message ? <p className="account-saved" role="status">{message}</p> : null}

      {step === "email" ? (
        <form className="auth-fields" onSubmit={sendCode}>
          <label>
            Email
            <input name="email" type="email" autoComplete="email" required maxLength={180} value={email} onChange={(event) => setEmail(event.target.value)} />
          </label>
          <button className="button" type="submit" disabled={pending}>{pending ? "Sending…" : "Send code"}</button>
        </form>
      ) : null}

      {step === "code" ? (
        <form className="auth-fields" onSubmit={verifyCode}>
          <label>
            Email code
            <input
              className="otp-input"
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
          <button className="button" type="submit" disabled={pending || code.length !== 6}>{pending ? "Checking…" : "Verify code"}</button>
          <button className="button button-quiet" type="button" onClick={() => sendCode()} disabled={pending}>Resend code</button>
        </form>
      ) : null}

      {step === "password" ? (
        <form className="auth-fields" onSubmit={savePassword}>
          <label>
            New password
            <input name="password" type="password" autoComplete="new-password" required minLength={MIN_PASSWORD_LENGTH} maxLength={200} value={password} onChange={(event) => setPassword(event.target.value)} />
          </label>
          <label>
            Confirm password
            <input name="confirmPassword" type="password" autoComplete="new-password" required minLength={MIN_PASSWORD_LENGTH} maxLength={200} value={confirmPassword} onChange={(event) => setConfirmPassword(event.target.value)} />
          </label>
          <button className="button" type="submit" disabled={pending}>{pending ? "Saving…" : "Change password"}</button>
        </form>
      ) : null}
    </div>
  );
}
