import { requestAdminEmailRecovery } from "@/lib/server/admin/account";
import { adminURL, adminRedirect } from "@/lib/server/admin/redirect";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  try {
    const result = await requestAdminEmailRecovery();
    const url = adminURL("/admin/forgot-email", request);
    url.searchParams.set("result", result);
    return adminRedirect(url);
  } catch {
    console.error("Admin email recovery failed");
    return adminRedirect(adminURL("/admin/forgot-email?result=email-unavailable", request));
  }
}
