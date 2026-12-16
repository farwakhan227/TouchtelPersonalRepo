"use client";

import Script from "next/script";
import { usePathname } from "next/navigation";
import { useEffect } from "react";
import { GA_MEASUREMENT_ID } from "@/lib/analytics";

/**
 * Google Analytics for the customer side of the live store only.
 * `enabled` is decided on the server from APP_URL (touchtel.ca), so local and prod.touchtel.ca never send visits.
 * Admin pages are never counted.
 */
export function GoogleAnalytics({ enabled }: { enabled: boolean }) {
  const pathname = usePathname() ?? "";
  const isAdmin = pathname === "/admin" || pathname.startsWith("/admin/");

  useEffect(() => {
    // Google's documented opt-out switch: also covers a visitor who moves into /admin without a page reload.
    (window as unknown as Record<string, unknown>)[`ga-disable-${GA_MEASUREMENT_ID}`] = isAdmin;
  }, [isAdmin]);

  if (!enabled || isAdmin) return null;
  return (
    <>
      <Script src={`https://www.googletagmanager.com/gtag/js?id=${GA_MEASUREMENT_ID}`} strategy="afterInteractive" />
      <Script id="google-analytics" strategy="afterInteractive">
        {`
          window.dataLayer = window.dataLayer || [];
          function gtag(){dataLayer.push(arguments);}
          gtag('js', new Date());
          gtag('config', '${GA_MEASUREMENT_ID}');
        `}
      </Script>
    </>
  );
}
