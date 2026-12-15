"use client";

import { useEffect, useState, type FormEvent } from "react";
import { customerErrorMessage } from "@/lib/customer/messages";
import { MIN_PASSWORD_LENGTH } from "@/lib/customer/password";

type Step = "loading" | "existing" | "needs-code" | "code" | "password" | "done" | "none";

async function readBody(response: Response) {
  return (await response.json().catch(() => null)) as { ok?: boolean; status?: string; error?: string; message?: string; previewCode?: string; email?: string } | null;
}

export function AccountClaimForm() {
  const [step, setStep] = useState<Step>("loading");
  const [email, setEmail] = useState("");
  const [code, setCode] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [previewCode, setPreviewCode] = useState("");
  const [pending, setPending] = useState(false);

  useEffect(() => {
    let active = true;
    fetch("/api/customer/account-claim")
      .then((response) => readBody(response))
      .then((body) => {
        if (!active) return;
        setEmail(body?.email ?? "");
        if (body?.status === "existing" || body?.status === "needs-code" || body?.status === "code" || body?.status === "expired") {
          setStep(body.status === "expired" ? "code" : body.status);
          setPreviewCode(body.previewCode ?? "");
          if (body.status === "expired") setError(customerErrorMessage("expired"));
          if (body.status === "code" && body.previewCode) setMessage("Email delivery is not configured, so no email was sent. Use this local code to test.");
        } else setStep("none");
      })
      .catch(() => {
        if (active) setStep("none");
      });
    return () => {
      active = false;
    };
  }, []);

  async function sendCode() {
    setPending(true);
    setError("");
    setMessage("");
    try {
      const response = await fetch("/api/customer/account-claim", { method: "POST" });
      const body = await readBody(response);
      if (body?.status === "code") {
        setStep("code");
        setPreviewCode(body.previewCode ?? "");
        setMessage(body.previewCode ? body.message || "Email delivery is not configured, so no email was sent. Use this local code to test." : `A 6-digit code was sent to ${email}.`);
      } else setError(body?.message || customerErrorMessage(body?.error));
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
      const response = await fetch("/api/customer/account-claim/verify", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ code }),
      });
      const body = await readBody(response);
      if (response.ok && body?.ok) {
        setStep("password");
        setCode("");
        setPreviewCode("");
        setMessage("Email confirmed. Choose a password for this account.");
      } else {
        setError(body?.message || customerErrorMessage(body?.error));
        if (body?.error === "expired" || body?.error === "too-many") setStep("needs-code");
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
      const response = await fetch("/api/customer/password", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ password, confirmPassword }),
      });
      const body = await readBody(response);
      if (response.ok && body?.ok) {
        setPassword("");
        setConfirmPassword("");
        setStep("done");
        setMessage("Your password was saved. You can sign in later with this email and password.");
      } else {
        setError(body?.message || customerErrorMessage(body?.error));
        if (body?.error === "proof-required") setStep("needs-code");
      }
    } catch {
      setError(customerErrorMessage("unavailable"));
    } finally {
      setPending(false);
    }
  }

  if (step === "loading" || step === "none") return null;

  return (
    <div className="password-settings">
      {error ? <p className="auth-error" role="alert">{error}</p> : null}
      {message ? <p className="account-saved" role="status">{message}</p> : null}
      {step === "existing" ? (
        <>
          <p>This email already has an account. Sign in to see this in My Account.</p>
          <p><a href="/login?next=/account">Sign in</a></p>
          <button className="button" type="button" onClick={sendCode} disabled={pending}>
            {pending ? "Sending…" : "Email me a code to set a new password"}
          </button>
        </>
      ) : null}
      {step === "needs-code" ? (
        <button className="button" type="button" onClick={sendCode} disabled={pending}>
          {pending ? "Sending…" : "Email me a code"}
        </button>
      ) : null}
      {step === "code" ? (
        <form className="auth-fields" onSubmit={verifyCode}>
          <p>Enter the 6-digit code sent to {email}.</p>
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
          <button className="button" type="submit" disabled={pending || code.length !== 6}>
            {pending ? "Checking…" : "Verify code"}
          </button>
          <button className="button button-quiet" type="button" onClick={sendCode} disabled={pending}>
            Resend code
          </button>
        </form>
      ) : null}
      {step === "password" ? (
        <form className="auth-fields" onSubmit={savePassword}>
          <label>
            New password
            <input name="password" type="password" autoComplete="new-password" required minLength={MIN_PASSWORD_LENGTH} maxLength={200} value={password} onChange={(event) => setPassword(event.target.value)} />
          </label>
          <label>
            Confirm new password
            <input name="confirmPassword" type="password" autoComplete="new-password" required minLength={MIN_PASSWORD_LENGTH} maxLength={200} value={confirmPassword} onChange={(event) => setConfirmPassword(event.target.value)} />
          </label>
          <button className="button" type="submit" disabled={pending}>{pending ? "Saving…" : "Save password"}</button>
        </form>
      ) : null}
      {step === "done" ? <a className="button" href="/account">Go to my account</a> : null}
    </div>
  );
}
