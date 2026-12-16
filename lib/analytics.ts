export const GA_MEASUREMENT_ID = "G-VQ4XM15DQX";

declare global {
  interface Window {
    dataLayer?: unknown[];
    gtag?: (...args: unknown[]) => void;
  }
}

/** Fire a GA4 event on the existing G-VQ4XM15DQX tag when available. */
export function trackEvent(name: string, params?: Record<string, string | number | boolean | undefined>) {
  if (typeof window === "undefined") return;
  const cleaned = params
    ? Object.fromEntries(Object.entries(params).filter(([, value]) => value !== undefined))
    : undefined;
  window.gtag?.("event", name, cleaned);
}

export function trackPhoneClick(label = "header") {
  trackEvent("phone_click", { event_category: "engagement", event_label: label });
}

export function trackWhatsAppClick(label = "float") {
  trackEvent("whatsapp_click", { event_category: "engagement", event_label: label });
}

export function trackDirectionsClick(label = "header") {
  trackEvent("directions_click", { event_category: "engagement", event_label: label });
}

export function trackRepairFormSubmit() {
  trackEvent("repair_form_submit", { event_category: "conversion", event_label: "book_a_repair" });
}

const ANALYTICS_HOSTS = new Set(["touchtel.ca", "www.touchtel.ca"]);

/** Analytics runs only when this site's own configured address (APP_URL) is the live store. */
export function analyticsEnabled(appUrl = process.env.APP_URL ?? "") {
  try {
    return ANALYTICS_HOSTS.has(new URL(appUrl).hostname);
  } catch {
    return false;
  }
}
