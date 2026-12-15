import { getDb } from "@/db";
import { adminSecurityEvents } from "@/db/schema";

export async function recordAdminSecurityEvent(input: {
  adminId: string;
  event: string;
  targetAdminId?: string | null;
  targetInviteId?: string | null;
}) {
  await getDb().insert(adminSecurityEvents).values({
    id: crypto.randomUUID(),
    adminId: input.adminId,
    event: input.event,
    targetAdminId: input.targetAdminId ?? null,
    targetInviteId: input.targetInviteId ?? null,
    createdAt: new Date().toISOString(),
  });
}
