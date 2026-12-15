export const MOBILE_LANDING_QUERY = "(max-width: 760px)";
export const HOME_CHOICE_KEY = "touchtel-home";

export function shouldOpenShopOnMobile(mobile: boolean, choseHome: boolean) {
  return mobile && !choseHome;
}

export function markHomeChoice() {
  try {
    sessionStorage.setItem(HOME_CHOICE_KEY, "1");
  } catch {
    /* Private browsing can block storage. Home stays available. */
  }
}

export function readHomeChoice() {
  try {
    return sessionStorage.getItem(HOME_CHOICE_KEY) === "1";
  } catch {
    return true;
  }
}
