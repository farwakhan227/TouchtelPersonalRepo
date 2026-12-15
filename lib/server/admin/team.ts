import { and, desc, eq, isNull, sql } from "drizzle-orm";
import { getDb, type DatabaseTransaction } from "@/db";
import { affectedRows, isDuplicateKey } from "@/db/result";
import {
  type AssignableAdminRole,
  adminInvitations,
  adminSessions,
  admins,
} from "@/db/schema";
import { ADMIN_MIN_PASSWORD_LENGTH } from "@/lib/server/admin/account";
import { recordAdminSecurityEvent } from "@/lib/server/admin/audit";
import { sendAdminEmail } from "@/lib/server/admin/mail";
import { allowAdminAttempt } from "@/lib/server/admin/rate-limit";
import type { AdminSessionUser } from "@/lib/server/admin-auth";
import { hashPassword } from "@/lib/server/password";
import { createSessionToken, hashSessionToken } from "@/lib/server/session";

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const INVITE_TTL_MS = 48 * 60 * 60 * 1000;
const ASSIGNABLE = new Set<AssignableAdminRole>(["admin", "staff"]);

export class AdminTeamError extends Error {
  constructor(readonly code: string) {
    super(code);
  }
}

function cleanName(value: unknown) {
  return String(value ?? "").replace(/\s+/g, " ").trim().slice(0, 80);
}

function cleanEmail(value: unknown) {
  return String(value ?? "").trim().toLowerCase().slice(0, 180);
}

function assignableRole(value: unknown): AssignableAdminRole | null {
  const role = String(value ?? "");
  return ASSIGNABLE.has(role as AssignableAdminRole) ? (role as AssignableAdminRole) : null;
}

function roleLabel(role: string) {
  if (role === "admin") return "Admin";
  if (role === "staff") return "Staff";
  if (role === "owner") return "Owner";
  return "Staff";
}

async function consumeInvitation(tx: DatabaseTransaction, id: string, now: string) {
  const result = await tx
    .update(adminInvitations)
    .set({ acceptedAt: now })
    .where(
      and(
        eq(adminInvitations.id, id),
        isNull(adminInvitations.acceptedAt),
        isNull(adminInvitations.revokedAt),
        sql`${adminInvitations.expiresAt} > ${now}`,
      ),
    );
  return affectedRows(result) === 1;
}

export async function listTeam() {
  const database = getDb();
  const members = await database
    .select({
      id: admins.id,
      name: admins.name,
      email: admins.email,
      role: admins.role,
      active: admins.active,
      lastLoginAt: admins.lastLoginAt,
      createdAt: admins.createdAt,
    })
    .from(admins)
    .orderBy(desc(admins.createdAt));
  const invitations = await database
    .select({
      id: adminInvitations.id,
      name: adminInvitations.name,
      email: adminInvitations.email,
      role: adminInvitations.role,
      expiresAt: adminInvitations.expiresAt,
      createdAt: adminInvitations.createdAt,
    })
    .from(adminInvitations)
    .where(and(isNull(adminInvitations.acceptedAt), isNull(adminInvitations.revokedAt)))
    .orderBy(desc(adminInvitations.createdAt));
  return { members, invitations };
}

export async function getTeamMember(id: string) {
  const database = getDb();
  const [member] = await database
    .select({
      id: admins.id,
      name: admins.name,
      email: admins.email,
      role: admins.role,
      active: admins.active,
      lastLoginAt: admins.lastLoginAt,
      createdAt: admins.createdAt,
    })
    .from(admins)
    .where(eq(admins.id, id))
    .limit(1);
  if (!member) return null;
  const [sessions] = await database
    .select({ count: sql<number>`count(*)` })
    .from(adminSessions)
    .where(eq(adminSessions.adminId, id));
  return { member, sessionCount: Number(sessions?.count ?? 0) };
}

async function assertEmailAvailable(email: string) {
  const database = getDb();
  const [admin] = await database.select({ id: admins.id }).from(admins).where(eq(admins.email, email)).limit(1);
  if (admin) throw new AdminTeamError("email-taken");
  const [pending] = await database
    .select({ id: adminInvitations.id })
    .from(adminInvitations)
    .where(and(eq(adminInvitations.email, email), isNull(adminInvitations.acceptedAt), isNull(adminInvitations.revokedAt)))
    .limit(1);
  if (pending) throw new AdminTeamError("invite-pending");
}

async function deliverInvitation(input: {
  email: string;
  name: string;
  role: AssignableAdminRole;
  inviterName: string;
  origin: string;
  token: string;
}) {
  const path = `/admin/accept-invite?token=${encodeURIComponent(input.token)}`;
  const role = roleLabel(input.role);
  const sent = await sendAdminEmail(
    input.email,
    `You have been invited to join TouchTel as ${role}`,
    [
      `Hello ${input.name},`,
      "",
      `${input.inviterName} has invited you to join the TouchTel team as ${role}.`,
      "",
      `Accept invitation and choose your password: ${new URL(path, input.origin).toString()}`,
      "",
      "This invitation expires in 48 hours and can be used once.",
    ].join("\n"),
  );
  if (sent === "sent") return path;
  if (sent === "not-configured" && process.env.NODE_ENV !== "production") return path;
throw new AdminTeamError("email-unavailable");
}

export async function inviteTeamMember(actor: AdminSessionUser, name: unknown, email: unknown, roleValue: unknown, origin: string) {
  const cleanedName = cleanName(name);
  const cleanedEmail = cleanEmail(email);
  const role = assignableRole(roleValue);
  if (cleanedName.length < 2) throw new AdminTeamError("name");
  if (!EMAIL_PATTERN.test(cleanedEmail)) throw new AdminTeamError("email-invalid");
  if (!role) throw new AdminTeamError("role");
  await assertEmailAvailable(cleanedEmail);
  const token = createSessionToken();
  const now = new Date();
  const id = crypto.randomUUID();
  await getDb().insert(adminInvitations).values({
    id,
    email: cleanedEmail,
    name: cleanedName,
    role,
    tokenHash: await hashSessionToken(token),
    expiresAt: new Date(now.getTime() + INVITE_TTL_MS).toISOString(),
    invitedByAdminId: actor.id,
    createdAt: now.toISOString(),
  });
  await recordAdminSecurityEvent({ adminId: actor.id, event: "team_member_invited", targetInviteId: id });
  try {
    const preview = await deliverInvitation({ email: cleanedEmail, name: cleanedName, role, inviterName: actor.name, origin, token });
    return { invitationId: id, preview };
  } catch (error) {
    if (error instanceof AdminTeamError) throw error;
    throw new AdminTeamError("email-unavailable");
  }
}

export async function resendTeamInvitation(actor: AdminSessionUser, invitationId: string, origin: string) {
  const [invite] = await getDb().select().from(adminInvitations).where(eq(adminInvitations.id, invitationId)).limit(1);
  if (!invite || invite.acceptedAt || invite.revokedAt) throw new AdminTeamError("invite-missing");
  const token = createSessionToken();
  const now = new Date();
  await getDb()
    .update(adminInvitations)
    .set({
      tokenHash: await hashSessionToken(token),
      expiresAt: new Date(now.getTime() + INVITE_TTL_MS).toISOString(),
    })
    .where(and(eq(adminInvitations.id, invite.id), isNull(adminInvitations.acceptedAt), isNull(adminInvitations.revokedAt)));
  await recordAdminSecurityEvent({ adminId: actor.id, event: "team_member_invited", targetInviteId: invite.id });
  const preview = await deliverInvitation({
    email: invite.email,
    name: invite.name,
    role: invite.role,
    inviterName: actor.name,
    origin,
    token,
  });
  return { invitationId: invite.id, preview };
}

/**
 * Creates a fresh invitation link without sending any email, so an owner/admin can share it themselves.
 * Tokens are stored hashed, so an old link cannot be read back: this issues a new token and
 * the previously emailed link stops working. The link is single use and expires in 48 hours.
 */
export async function createTeamInvitationLink(actor: AdminSessionUser, invitationId: string, origin: string) {
  const [invite] = await getDb().select().from(adminInvitations).where(eq(adminInvitations.id, invitationId)).limit(1);
  if (!invite || invite.acceptedAt || invite.revokedAt) throw new AdminTeamError("invite-missing");
  const token = createSessionToken();
  const result = await getDb()
    .update(adminInvitations)
    .set({
      tokenHash: await hashSessionToken(token),
      expiresAt: new Date(Date.now() + INVITE_TTL_MS).toISOString(),
    })
    .where(and(eq(adminInvitations.id, invite.id), isNull(adminInvitations.acceptedAt), isNull(adminInvitations.revokedAt)));
  if (affectedRows(result) !== 1) throw new AdminTeamError("invite-missing");
  await recordAdminSecurityEvent({ adminId: actor.id, event: "team_invite_link_created", targetInviteId: invite.id });
  const path = `/admin/accept-invite?token=${encodeURIComponent(token)}`;
  return new URL(path, origin).toString();
}

export async function revokeTeamInvitation(actor: AdminSessionUser, invitationId: string) {
  const now = new Date().toISOString();
  const result = await getDb()
    .update(adminInvitations)
    .set({ revokedAt: now })
    .where(and(eq(adminInvitations.id, invitationId), isNull(adminInvitations.acceptedAt), isNull(adminInvitations.revokedAt)));
  if (affectedRows(result) !== 1) throw new AdminTeamError("invite-missing");
  await recordAdminSecurityEvent({ adminId: actor.id, event: "team_invite_revoked", targetInviteId: invitationId });
}

export async function devInvitationIsPending(id: string) {
  if (!/^[0-9a-f-]{36}$/i.test(id)) return false;
  const [row] = await getDb()
    .select({
      acceptedAt: adminInvitations.acceptedAt,
      revokedAt: adminInvitations.revokedAt,
      expiresAt: adminInvitations.expiresAt,
    })
    .from(adminInvitations)
    .where(eq(adminInvitations.id, id))
    .limit(1);
  if (!row || row.acceptedAt || row.revokedAt) return false;
  return row.expiresAt > new Date().toISOString();
}

export async function previewTeamInvitation(token: string) {
  if (!token || token.length > 200) return { error: "token-invalid" as const };
  const [invite] = await getDb()
    .select({
      name: adminInvitations.name,
      email: adminInvitations.email,
      role: adminInvitations.role,
      expiresAt: adminInvitations.expiresAt,
      acceptedAt: adminInvitations.acceptedAt,
      revokedAt: adminInvitations.revokedAt,
    })
    .from(adminInvitations)
    .where(eq(adminInvitations.tokenHash, await hashSessionToken(token)))
    .limit(1);
  if (!invite) return { error: "token-invalid" as const };
  if (invite.acceptedAt) return { error: "token-used" as const };
  if (invite.revokedAt) return { error: "token-revoked" as const };
  if (invite.expiresAt <= new Date().toISOString()) return { error: "token-expired" as const };
  return { invite };
}

export async function acceptTeamInvitation(token: string, password: string, confirmPassword: string) {
  if (!token || token.length > 200) throw new AdminTeamError("token-invalid");
  if (!(await allowAdminAttempt("invite-accept", token))) throw new AdminTeamError("limited");
  if (password.length < ADMIN_MIN_PASSWORD_LENGTH || password.length > 200) throw new AdminTeamError("password-rules");
  if (password !== confirmPassword) throw new AdminTeamError("password-mismatch");
  const preview = await previewTeamInvitation(token);
  if ("error" in preview && preview.error) throw new AdminTeamError(preview.error);
  const tokenHash = await hashSessionToken(token);
  const [invite] = await getDb()
    .select()
    .from(adminInvitations)
    .where(eq(adminInvitations.tokenHash, tokenHash))
    .limit(1);
  if (!invite || (invite.role !== "admin" && invite.role !== "staff")) throw new AdminTeamError("token-invalid");
  const [existing] = await getDb().select({ id: admins.id }).from(admins).where(eq(admins.email, invite.email)).limit(1);
  if (existing) throw new AdminTeamError("email-taken");
  const now = new Date().toISOString();
  const passwordHash = await hashPassword(password);
  const adminId = crypto.randomUUID();
  try {
    const accepted = await getDb().transaction(async (tx) => {
      if (!(await consumeInvitation(tx, invite.id, now))) return false;
      await tx.insert(admins).values({
        id: adminId,
        name: invite.name,
        email: invite.email,
        passwordHash,
        role: invite.role,
        active: true,
        createdAt: now,
        updatedAt: now,
      });
      return true;
    });
    if (!accepted) throw new AdminTeamError("token-used");
  } catch (error) {
    if (error instanceof AdminTeamError) throw error;
    if (isDuplicateKey(error, "email")) throw new AdminTeamError("email-taken");
    throw new AdminTeamError("unavailable");
  }
  await recordAdminSecurityEvent({
    adminId,
    event: "team_invite_accepted",
    targetAdminId: adminId,
    targetInviteId: invite.id,
  });
}

function protectOwner(actor: AdminSessionUser, target: { id: string; role: string }) {
  if (target.role === "owner" || target.id === actor.id) throw new AdminTeamError("owner-protected");
}

export async function updateTeamMemberRole(actor: AdminSessionUser, memberId: string, roleValue: unknown) {
  const role = assignableRole(roleValue);
  if (!role) throw new AdminTeamError("role");
  const [target] = await getDb().select({ id: admins.id, role: admins.role }).from(admins).where(eq(admins.id, memberId)).limit(1);
  if (!target) throw new AdminTeamError("member-missing");
  protectOwner(actor, target);
  if (target.role === role) return;
  const now = new Date().toISOString();
  await getDb().update(admins).set({ role, updatedAt: now }).where(eq(admins.id, target.id));
  await recordAdminSecurityEvent({ adminId: actor.id, event: "team_member_role_changed", targetAdminId: target.id });
}

export async function setTeamMemberActive(actor: AdminSessionUser, memberId: string, active: boolean) {
  const [target] = await getDb().select({ id: admins.id, role: admins.role, active: admins.active }).from(admins).where(eq(admins.id, memberId)).limit(1);
  if (!target) throw new AdminTeamError("member-missing");
  protectOwner(actor, target);
  if (target.active === active) return;
  const now = new Date().toISOString();
  await getDb().update(admins).set({ active, updatedAt: now }).where(eq(admins.id, target.id));
  if (!active) await getDb().delete(adminSessions).where(eq(adminSessions.adminId, target.id));
  await recordAdminSecurityEvent({
    adminId: actor.id,
    event: active ? "team_member_reactivated" : "team_member_deactivated",
    targetAdminId: target.id,
  });
}

export async function revokeTeamMemberSessions(actor: AdminSessionUser, memberId: string) {
  const [target] = await getDb().select({ id: admins.id, role: admins.role }).from(admins).where(eq(admins.id, memberId)).limit(1);
  if (!target) throw new AdminTeamError("member-missing");
  protectOwner(actor, target);
  await getDb().delete(adminSessions).where(eq(adminSessions.adminId, target.id));
  await recordAdminSecurityEvent({ adminId: actor.id, event: "team_member_sessions_revoked", targetAdminId: target.id });
}
