import { adminRedirect } from "@/lib/server/admin/redirect";
import { ADMIN_SESSION_COOKIE, adminSessionCookieOptions, destroyAdminSession } from "@/lib/server/admin-auth";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  try {
    await destroyAdminSession();
  } catch (error) {
    console.error("Admin logout failed", error instanceof Error ? error.message : "unknown error");
  }

  const response = adminRedirect("/admin/login", request);
  response.cookies.set(ADMIN_SESSION_COOKIE, "", adminSessionCookieOptions(0));
  return response;
}
