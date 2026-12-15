import { CopyInviteLinkButton } from "@/components/admin/copy-invite-link-button";
import { InviteNotice } from "@/components/admin/dev-invite-notice";
import { formatTorontoDateTime } from "@/lib/admin/calendar-date";
import { readDevInviteLink } from "@/lib/server/admin/dev-invite";
import { listTeam } from "@/lib/server/admin/team";
import type { Metadata } from "next";
import Link from "next/link";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Team · Admin" };

const SAVED: Record<string, string> = {
  invited: "Invitation email sent.",
  resent: "A new invitation email was sent.",
  revoked: "Invitation revoked.",
};

const ERRORS: Record<string, string> = {
  name: "Enter the team member's name.",
  "email-invalid": "Enter a valid email address.",
  "email-taken": "That email is already used by an administrator.",
  "invite-pending": "An invitation is already pending for that email. Resend or revoke it.",
  role: "Choose Admin or Staff.",
  "email-unavailable": "The invitation was saved, but the email could not be sent. Use Copy link in the Invitations list to share it yourself.",
  "invite-missing": "That invitation is no longer pending.",
  unavailable: "The team change could not be saved. Try again.",
};

const ROLES: Record<string, string> = {
  owner: "Owner",
  admin: "Admin",
  staff: "Staff",
};

function when(value: string | null) {
  if (!value) return "Not recorded yet";
  return formatTorontoDateTime(value);
}

export default async function AdminTeamPage({
  searchParams,
}: {
  searchParams: Promise<{ saved?: string; error?: string }>;
}) {
  const params = await searchParams;
  const { members, invitations } = await listTeam();
  const invitationHref = await readDevInviteLink();
  const saved = params.saved && params.saved !== "invite-preview" ? SAVED[params.saved] : undefined;
  const error = params.error ? ERRORS[params.error] ?? ERRORS.unavailable : undefined;
  const now = new Date().toISOString();

  return (
    <div className="admin-account">
      <h1>Team</h1>
      {saved ? <p className="admin-banner">{saved}</p> : null}
      {error ? <p className="admin-banner admin-banner-error" role="alert">{error}</p> : null}
      {invitationHref ? <InviteNotice href={invitationHref} /> : null}

      <section className="admin-panel-card">
        <h2>Add team member</h2>
        <p>They choose their own password from the invitation link. No shared or temporary password is created.</p>
        <form className="admin-form" method="post" action="/api/admin/team/invitations">
          <label>
            Name
            <input name="name" required minLength={2} maxLength={80} autoComplete="name" />
          </label>
          <label>
            Email
            <input name="email" type="email" required maxLength={180} autoComplete="email" />
          </label>
          <label>
            Role
            <select name="role" defaultValue="staff" required>
              <option value="admin">Admin</option>
              <option value="staff">Staff</option>
            </select>
          </label>
          <button className="admin-primary" type="submit">Add team member</button>
        </form>
      </section>

      <section className="admin-panel-card">
        <h2>Invitations</h2>
        {invitations.length === 0 ? <p>No pending invitations.</p> : (
          <div className="admin-table-wrap">
            <table className="admin-table">
              <thead>
                <tr>
                  <th>Name</th>
                  <th>Email</th>
                  <th>Role</th>
                  <th>Status</th>
                  <th>Invited</th>
                  <th>Actions</th>
                </tr>
              </thead>
              <tbody>
                {invitations.map((invite) => {
                  const expired = invite.expiresAt <= now;
                  return (
                    <tr key={invite.id}>
                      <td>{invite.name}</td>
                      <td>{invite.email}</td>
                      <td>{ROLES[invite.role] ?? "Staff"}</td>
                      <td>{expired ? "Invitation expired" : "Invitation pending"}</td>
                      <td>{when(invite.createdAt)}</td>
                      <td>
                        <div className="admin-form-actions">
                          <form method="post" action="/api/admin/team/invitations/resend">
                            <input type="hidden" name="invitationId" value={invite.id} />
                            <button className="admin-quiet" type="submit">Resend</button>
                          </form>
                          <CopyInviteLinkButton invitationId={invite.id} />
                          <form method="post" action="/api/admin/team/invitations/revoke">
                            <input type="hidden" name="invitationId" value={invite.id} />
                            <button className="admin-quiet" type="submit">Revoke</button>
                          </form>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section className="admin-panel-card">
        <h2>Members</h2>
        <div className="admin-table-wrap">
          <table className="admin-table">
            <thead>
              <tr>
                <th>Name</th>
                <th>Email</th>
                <th>Role</th>
                <th>Status</th>
                <th>Last login</th>
                <th>Created</th>
              </tr>
            </thead>
            <tbody>
              {members.map((member) => (
                <tr key={member.id} data-member={member.id} data-role={member.role}>
                  <td>{member.role === "owner" ? member.name : <Link href={`/admin/team/${member.id}`}>{member.name}</Link>}</td>
                  <td>{member.email}</td>
                  <td>{ROLES[member.role] ?? "Staff"}</td>
                  <td>{member.active ? "Active" : "Inactive"}</td>
                  <td>{when(member.lastLoginAt)}</td>
                  <td>{when(member.createdAt)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
