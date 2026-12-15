import { safeAdminInvitePreview } from "@/lib/admin/invite-link";
import { requireApiCapability } from "@/lib/server/admin/access";
import { attachDevInviteCookie } from "@/lib/server/admin/dev-invite";
import { AdminTeamError, inviteTeamMember } from "@/lib/server/admin/team";
import { publicOrigin } from "@/lib/server/public-url";
import { adminURL, adminRedirect } from "@/lib/server/admin/redirect";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  const gate = await requireApiCapability(request, "team");
  if (gate.denied || !gate.admin) return gate.denied;
  const form = await request.formData();
  try {
    const invited = await inviteTeamMember(gate.admin, form.get("name"), form.get("email"), form.get("role"), publicOrigin(request));
    const preview = safeAdminInvitePreview(invited.preview);
    const url = adminURL("/admin/team", request);
    url.searchParams.set("saved", preview ? "invite-preview" : "invited");
    const response = adminRedirect(url);
    return attachDevInviteCookie(response, invited.invitationId, preview);
  } catch (error) {
    const code = error instanceof AdminTeamError ? error.code : "unavailable";
    if (!(error instanceof AdminTeamError)) console.error("Team invitation failed");
    return adminRedirect(adminURL(`/admin/team?error=${code}`, request));
  }
}
