import { formatTorontoDateTime } from "@/lib/admin/calendar-date";
import { getTeamMember } from "@/lib/server/admin/team";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Team member · Admin" };

const SAVED: Record<string, string> = {
  role: "Role updated.",
  deactivate: "Team member deactivated and signed out.",
  activate: "Team member reactivated.",
  sessions: "Team member signed out of every session.",
};

const ERRORS: Record<string, string> = {
  role: "Choose Admin or Staff.",
  "owner-protected": "The owner account cannot be changed from Team.",
  "member-missing": "That team member could not be found.",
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

export default async function TeamMemberPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ saved?: string; error?: string }>;
}) {
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const result = await getTeamMember(id);
  if (!result) notFound();
  const { member, sessionCount } = result;
  const query = await searchParams;
  const saved = query.saved ? SAVED[query.saved] : undefined;
  const error = query.error ? ERRORS[query.error] ?? ERRORS.unavailable : undefined;
  const manageable = member.role === "admin" || member.role === "staff";

  return (
    <div className="admin-account">
      <p><Link href="/admin/team">Back to team</Link></p>
      <h1>{member.name}</h1>
      {saved ? <p className="admin-banner">{saved}</p> : null}
      {error ? <p className="admin-banner admin-banner-error" role="alert">{error}</p> : null}

      <section className="admin-panel-card">
        <h2>Profile</h2>
        <dl className="payment-details">
          <dt>Name</dt>
          <dd>{member.name}</dd>
          <dt>Email</dt>
          <dd>{member.email}</dd>
          <dt>Role</dt>
          <dd>{ROLES[member.role] ?? "Staff"}</dd>
          <dt>Status</dt>
          <dd>{member.active ? "Active" : "Inactive"}</dd>
          <dt>Created</dt>
          <dd>{when(member.createdAt)}</dd>
          <dt>Last login</dt>
          <dd>{when(member.lastLoginAt)}</dd>
          <dt>Active sessions</dt>
          <dd>{sessionCount}</dd>
        </dl>
      </section>

      {manageable ? (
        <>
          <section className="admin-panel-card">
            <h2>Role</h2>
            <form className="admin-form" method="post" action="/api/admin/team/members">
              <input type="hidden" name="memberId" value={member.id} />
              <input type="hidden" name="action" value="role" />
              <label>
                Role
                <select name="role" defaultValue={member.role}>
                  <option value="admin">Admin</option>
                  <option value="staff">Staff</option>
                </select>
              </label>
              <button className="admin-primary" type="submit">Save role</button>
            </form>
          </section>
          <section className="admin-panel-card">
            <h2>Access</h2>
            <div className="admin-form-actions">
              <form method="post" action="/api/admin/team/members">
                <input type="hidden" name="memberId" value={member.id} />
                <input type="hidden" name="action" value={member.active ? "deactivate" : "activate"} />
                <button className="admin-quiet" type="submit">{member.active ? "Deactivate account" : "Activate account"}</button>
              </form>
              <form method="post" action="/api/admin/team/members">
                <input type="hidden" name="memberId" value={member.id} />
                <input type="hidden" name="action" value="sessions" />
                <button className="admin-quiet" type="submit">Log out of all sessions</button>
              </form>
            </div>
          </section>
        </>
      ) : (
        <section className="admin-panel-card">
          <h2>Owner protection</h2>
          <p>The owner account stays active and keeps the owner role. Change the owner password and email from Account.</p>
        </section>
      )}
    </div>
  );
}
