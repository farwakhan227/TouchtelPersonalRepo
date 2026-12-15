"use client";

import { useState } from "react";
import { toast } from "sonner";

async function writeClipboard(text: string) {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    // The clipboard API can be unavailable (for example on plain http). Fall back to a selection copy.
  }
  const field = document.createElement("textarea");
  field.value = text;
  field.setAttribute("readonly", "");
  field.style.position = "fixed";
  field.style.left = "-9999px";
  document.body.appendChild(field);
  field.select();
  const copied = document.execCommand("copy");
  field.remove();
  return copied;
}

/** Creates a fresh one-time invitation link (no email) and copies it to the clipboard. */
export function CopyInviteLinkButton({ invitationId }: { invitationId: string }) {
  const [pending, setPending] = useState(false);

  async function copy() {
    if (pending) return;
    setPending(true);
    try {
      const body = new FormData();
      body.set("invitationId", invitationId);
      const response = await fetch("/api/admin/team/invitations/link", { method: "POST", body });
      const data = (await response.json().catch(() => null)) as { link?: string; error?: string } | null;
      if (!response.ok || !data?.link) {
        toast.error(data?.error === "invite-missing" ? "That invitation is no longer pending." : "The invitation link could not be created.");
        return;
      }
      if (await writeClipboard(data.link)) toast.success("Invitation link copied. It works once and expires in 48 hours.");
      else toast.error("Could not copy to the clipboard. Please try again.");
    } catch {
      toast.error("The invitation link could not be created.");
    } finally {
      setPending(false);
    }
  }

  return (
    <button className="admin-quiet admin-copy-invite" type="button" onClick={copy} disabled={pending}>
      {pending ? "Copying…" : "Copy link"}
    </button>
  );
}
