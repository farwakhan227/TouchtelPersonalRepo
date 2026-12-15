"use client";

import { useState } from "react";

export function VerifyEmailButton({ verified }: { verified: boolean }) {
  const [message, setMessage] = useState("");
  const [previewUrl, setPreviewUrl] = useState("");
  const [pending, setPending] = useState(false);

  async function sendVerification() {
    setPending(true);
    setMessage("");
    setPreviewUrl("");
    try {
      const response = await fetch("/api/customer/verify-email", { method: "POST" });
      const body = (await response.json().catch(() => null)) as { status?: string; previewUrl?: string } | null;
      if (body?.status === "sent") setMessage("Verification email sent.");
      else if (body?.status === "already-verified") setMessage("Your email has been verified.");
      else if (body?.status === "not-configured" && body.previewUrl) {
        setMessage("Email delivery is not configured, so no email was sent. Use this local verification link to test.");
        setPreviewUrl(body.previewUrl);
      } else if (body?.status === "not-configured") {
        setMessage("Verification email could not be sent because email delivery is not configured.");
      } else setMessage("The verification email could not be sent. Try again.");
    } catch {
      setMessage("The verification email could not be sent. Try again.");
    } finally {
      setPending(false);
    }
  }

  return (
    <div className="verify-email">
      <p>Status: {verified ? <strong>Verified ✓</strong> : "Unverified"}</p>
      {verified ? null : (
        <button className="button" type="button" onClick={sendVerification} disabled={pending}>
          {pending ? "Sending…" : "Verify email"}
        </button>
      )}
      {message ? <p role="status">{message}</p> : null}
      {previewUrl ? <p><a href={previewUrl}>Open verification link</a></p> : null}
    </div>
  );
}
