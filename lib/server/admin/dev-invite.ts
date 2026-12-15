import { safeAdminInvitePreview } from "@/lib/admin/invite-link";
import { devInvitationIsPending } from "@/lib/server/admin/team";
import { cookies } from "next/headers";
import { NextResponse } from "next/server";

export const DEV_INVITE_COOKIE = "admin_dev_invite";

function cookieOptions(maxAge: number) {
  return {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax" as const,
    path: "/",
    maxAge,
  };
}

function pack(id: string, path: string) {
  const bytes = new TextEncoder().encode(JSON.stringify({ id, path }));
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replaceAll("+", "-").replaceAll("/", "_").replaceAll("=", "");
}

function unpack(value: string) {
  try {
    const padded = value.replaceAll("-", "+").replaceAll("_", "/") + "=".repeat((4 - (value.length % 4)) % 4);
    const binary = atob(padded);
    const bytes = Uint8Array.from(binary, (char) => char.charCodeAt(0));
    const parsed = JSON.parse(new TextDecoder().decode(bytes)) as { id?: unknown; path?: unknown };
    const id = typeof parsed.id === "string" ? parsed.id : "";
    const path = safeAdminInvitePreview(typeof parsed.path === "string" ? parsed.path : null);
    if (!/^[0-9a-f-]{36}$/i.test(id) || !path) return null;
    return { id, path };
  } catch {
    return null;
  }
}

export function attachDevInviteCookie(response: NextResponse, invitationId: string, path: string | null) {
  const safePath = safeAdminInvitePreview(path);
  if (!safePath) return response;
  response.cookies.set(DEV_INVITE_COOKIE, pack(invitationId, safePath), cookieOptions(48 * 60 * 60));
  return response;
}

export function clearDevInviteCookie(response: NextResponse) {
  response.cookies.set(DEV_INVITE_COOKIE, "", cookieOptions(0));
  return response;
}

export async function readDevInviteLink() {

  const value = (await cookies()).get(DEV_INVITE_COOKIE)?.value;
  if (!value) return null;
  const packed = unpack(value);
  if (!packed || !(await devInvitationIsPending(packed.id))) return null;
  return packed.path;
}

export function devInviteCookieMatches(request: Request, invitationId: string) {
  const header = request.headers.get("cookie") ?? "";
  const pair = header.split(";").map((part) => part.trim()).find((part) => part.startsWith(`${DEV_INVITE_COOKIE}=`));
  if (!pair) return false;
  const packed = unpack(decodeURIComponent(pair.slice(DEV_INVITE_COOKIE.length + 1)));
  return packed?.id === invitationId;
}
