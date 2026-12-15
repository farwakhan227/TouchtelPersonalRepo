"use client";

import { markHomeChoice, MOBILE_LANDING_QUERY, readHomeChoice, shouldOpenShopOnMobile } from "@/lib/site/mobile-landing";
import { useEffect } from "react";

export function MobileShopLanding() {
  useEffect(() => {
    const mobile = window.matchMedia(MOBILE_LANDING_QUERY).matches;
    if (!shouldOpenShopOnMobile(mobile, readHomeChoice())) return;
    markHomeChoice();
    window.location.replace("/shop");
  }, []);
  return null;
}
