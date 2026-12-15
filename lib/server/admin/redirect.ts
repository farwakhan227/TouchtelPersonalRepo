import { redirect } from "next/navigation";
import { NextResponse } from "next/server";

/** Build internal destinations without publishing APP_URL or a proxy bind address. */
export function adminURL(path: string, request?: Request) {
  const url = new URL(path, request?.url ?? 'http://admin.internal');
  if (!path.startsWith('/admin') || path.includes('\\') || !/^\/admin(?:\/|$)/.test(url.pathname)) {
    throw new Error('Invalid admin redirect.');
  }
  return url;
}

/** Relative Location keeps browser navigation on the current origin, including behind proxies. */
export function adminRedirect(path: string | URL, request?: Request) {
  const url = adminURL(typeof path === 'string' ? path : `${path.pathname}${path.search}${path.hash}`, request);
  return new NextResponse(null, {status: 303, headers: {Location: `${url.pathname}${url.search}${url.hash}`}});
}

export function redirectToPublicPage(path: string): never {
  const url = adminURL(path);
  redirect(`${url.pathname}${url.search}${url.hash}`);
}
