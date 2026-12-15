import { safeAdminInvitePreview } from "@/lib/admin/invite-link";
import { requireApiCapability } from "@/lib/server/admin/access";
import { attachDevInviteCookie } from "@/lib/server/admin/dev-invite";
import { AdminTeamError, resendTeamInvitation } from "@/lib/server/admin/team";
import { publicOrigin } from "@/lib/server/public-url";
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
    const resent = await resendTeamInvitation(gate.admin, invitationId, publicOrigin(request));
    const preview = safeAdminInvitePreview(resent.preview);
    const url = adminURL("/admin/team", request);
    url.searchParams.set("saved", preview ? "invite-preview" : "resent");
    const response = adminRedirect(url);
    return attachDevInviteCookie(response, resent.invitationId, preview);
  } catch (error) {
    const code = error instanceof AdminTeamError ? error.code : "unavailable";
    if (!(error instanceof AdminTeamError)) console.error("Team invitation resend failed");
    return adminRedirect(adminURL(`/admin/team?error=${code}`, request));
  }
}
