"use client";

import { useEffect } from "react";

/**
 * Ends the admin session when the last admin tab is closed.
 * Open pages ping every 5 seconds. Leaving a page tells the server the session may end in 20 seconds,
 * and the next page (or another open tab) cancels that by pinging again.
 */
export function AdminSessionGuard() {
  useEffect(() => {
    const ping = () => {
      fetch("/api/admin/session/keepalive", { method: "POST", credentials: "same-origin", keepalive: true })
        .then((response) => {
          if (response.status === 401) window.location.href = "/admin/login";
        })
        .catch(() => undefined);
    };
    const leaving = () => {
      const sent = navigator.sendBeacon?.("/api/admin/session/closing") ?? false;
      if (!sent) fetch("/api/admin/session/closing", { method: "POST", credentials: "same-origin", keepalive: true }).catch(() => undefined);
    };
    ping();
    const timer = window.setInterval(ping, 5000);
    const onVisible = () => {
      if (document.visibilityState === "visible") ping();
    };
    document.addEventListener("visibilitychange", onVisible);
    window.addEventListener("pagehide", leaving);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", onVisible);
      window.removeEventListener("pagehide", leaving);
    };
  }, []);
  return null;
}
