import { requireApiCapability } from "@/lib/server/admin/access";
import { AdminTeamError, revokeTeamMemberSessions, setTeamMemberActive, updateTeamMemberRole } from "@/lib/server/admin/team";
import { adminURL, adminRedirect } from "@/lib/server/admin/redirect";

export const dynamic = "force-dynamic";

function safeId(value: string) {
  return /^[0-9a-f-]{36}$/i.test(value) ? value : "";
}

export async function POST(request: Request) {
  const gate = await requireApiCapability(request, "team");
  if (gate.denied || !gate.admin) return gate.denied;
  const form = await request.formData();
  const memberId = safeId(String(form.get("memberId") ?? ""));
  const action = String(form.get("action") ?? "");
  const back = adminURL(memberId ? `/admin/team/${memberId}` : "/admin/team", request);
  try {
    if (!memberId) throw new AdminTeamError("member-missing");
    if (action === "role") await updateTeamMemberRole(gate.admin, memberId, form.get("role"));
    else if (action === "deactivate") await setTeamMemberActive(gate.admin, memberId, false);
    else if (action === "activate") await setTeamMemberActive(gate.admin, memberId, true);
    else if (action === "sessions") await revokeTeamMemberSessions(gate.admin, memberId);
    else throw new AdminTeamError("unavailable");
    back.searchParams.set("saved", action);
    return adminRedirect(back);
  } catch (error) {
    const code = error instanceof AdminTeamError ? error.code : "unavailable";
    if (!(error instanceof AdminTeamError)) console.error("Team member update failed");
    back.searchParams.set("error", code);
    return adminRedirect(back);
  }
}
