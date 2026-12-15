import { NextResponse } from "next/server";
import { requireApiCapability } from "@/lib/server/admin/access";
import { AdminTeamError, createTeamInvitationLink } from "@/lib/server/admin/team";
import { publicOrigin } from "@/lib/server/public-url";

export const dynamic = "force-dynamic";

function safeId(value: unknown) {
  const text = String(value ?? "");
  return /^[0-9a-f-]{36}$/i.test(text) ? text : "";
}

/** Returns a fresh one-time invitation link as JSON (no email is sent). Owners/admins with team access only. */
export async function POST(request: Request) {
  const gate = await requireApiCapability(request, "team");
  if (gate.denied || !gate.admin) return NextResponse.json({ error: "forbidden" }, { status: 403, headers: { "Cache-Control": "no-store" } });
  const form = await request.formData().catch(() => null);
  const invitationId = safeId(form?.get("invitationId"));
  try {
    if (!invitationId) throw new AdminTeamError("invite-missing");
    const link = await createTeamInvitationLink(gate.admin, invitationId, publicOrigin(request));
    return NextResponse.json({ link }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    const code = error instanceof AdminTeamError ? error.code : "unavailable";
    if (!(error instanceof AdminTeamError)) console.error("Team invitation link failed");
    return NextResponse.json({ error: code }, { status: code === "invite-missing" ? 404 : 500, headers: { "Cache-Control": "no-store" } });
  }
}
