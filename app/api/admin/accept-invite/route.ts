import { AdminTeamError, acceptTeamInvitation } from "@/lib/server/admin/team";
import { adminURL, adminRedirect } from "@/lib/server/admin/redirect";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  const form = await request.formData();
  const token = String(form.get("token") ?? "");
  const back = adminURL("/admin/accept-invite", request);
  if (/^[A-Za-z0-9_-]{20,200}$/.test(token)) back.searchParams.set("token", token);
  try {
    await acceptTeamInvitation(token, String(form.get("password") ?? ""), String(form.get("confirmPassword") ?? ""));
    return adminRedirect(adminURL("/admin/login?notice=invited", request));
  } catch (error) {
    const code = error instanceof AdminTeamError ? error.code : "unavailable";
    if (!(error instanceof AdminTeamError)) console.error("Team invitation acceptance failed");
    back.searchParams.set("error", code);
    return adminRedirect(back);
  }
}
