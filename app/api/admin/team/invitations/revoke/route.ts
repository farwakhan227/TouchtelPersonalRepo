import { requireApiCapability } from "@/lib/server/admin/access";
import { clearDevInviteCookie, devInviteCookieMatches } from "@/lib/server/admin/dev-invite";
import { AdminTeamError, revokeTeamInvitation } from "@/lib/server/admin/team";
import { adminURL, adminRedirect } from "@/lib/server/admin/redirect";

export const dynamic = "force-dynamic";

function safeId(value: string) {
  return /^[0-9a-f-]{36}$/i.test(value) ? value : "";
}

export async function POST(request: Request) {
  const gate = await requireApiCapability(request, "team");
  if (gate.denied || !gate.admin) return gate.denied;
  const form = await request.formData();
  const invitationId = safeId(String(form.get("invitationId") ?? ""));
  try {
    if (!invitationId) throw new AdminTeamError("invite-missing");
    await revokeTeamInvitation(gate.admin, invitationId);
    const response = adminRedirect(adminURL("/admin/team?saved=revoked", request));
    if (devInviteCookieMatches(request, invitationId)) clearDevInviteCookie(response);
    return response;
  } catch (error) {
    const code = error instanceof AdminTeamError ? error.code : "unavailable";
    if (!(error instanceof AdminTeamError)) console.error("Team invitation revoke failed");
    return adminRedirect(adminURL(`/admin/team?error=${code}`, request));
  }
}
