"use client";

import { useState } from "react";

export function InviteNotice({ href }: { href: string }) {
  const [message, setMessage] = useState("");

  async function copyLink() {
    const link = new URL(href, window.location.origin).toString();
    try {
      await navigator.clipboard.writeText(link);
      setMessage("Invitation link copied.");
      return;
    } catch {
      // The clipboard API can be unavailable. Fall back to a selection copy.
    }
    const field = document.createElement("textarea");
    field.value = link;
    field.setAttribute("readonly", "");
    field.style.position = "fixed";
    field.style.left = "-9999px";
    document.body.appendChild(field);
    field.select();
    const copied = document.execCommand("copy");
    field.remove();
    setMessage(copied ? "Invitation link copied." : "The invitation link could not be copied.");
  }

  return (
    <section className="admin-panel-card" aria-label="Invitation link">
      <h2>Invitation link</h2>
      <p>The invitation link expires in 48 hours and can be used once.</p>
      <p>You can copy this link and share it privately with the team member.</p>
      <div className="admin-form-actions">
        <button className="admin-primary" type="button" onClick={copyLink}>
          Copy invitation link
        </button>
        <a className="admin-quiet" href={href} target="_blank" rel="noopener noreferrer">
          Open invitation
        </a>
      </div>
      {message ? <p role="status">{message}</p> : null}
    </section>
  );
}
