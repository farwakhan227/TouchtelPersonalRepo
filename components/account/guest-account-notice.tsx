"use client";

import { useEffect, useState } from "react";
import { toast } from "sonner";
import { Toaster } from "@/components/ui/sonner";

function readAccountUrl(url: string) {
  if (url) return url;
  const fromCookie = document.cookie.split("; ").find((part) => part.startsWith("guest_account_link="));
  if (!fromCookie) return "";
  document.cookie = "guest_account_link=; Max-Age=0; path=/";
  return decodeURIComponent(fromCookie.slice("guest_account_link=".length));
}

export function GuestAccountNotice({ url = "" }: { url?: string }) {
  const [link, setLink] = useState("");

  useEffect(() => {
    const next = readAccountUrl(url);
    if (!next) return;
    setLink(next);
    toast.message("We have sent the URL to verify and login");
  }, [url]);

  return (
    <>
      <Toaster position="bottom-right" theme="light" richColors closeButton />
      {link ? (
        <aside className="guest-account-notice" role="status">
          <p>We have sent the URL to verify and login</p>
          <a href={link}>{link}</a>
        </aside>
      ) : null}
    </>
  );
}
