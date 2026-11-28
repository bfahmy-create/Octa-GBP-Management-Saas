"use server";
import bcrypt from "bcryptjs";
import { redirect } from "next/navigation";
import { db } from "@/lib/db";
import { createSession, currentUserId } from "@/lib/auth/session";
import { audit } from "@/lib/audit";

export async function acceptInvite(token: string, form: FormData) {
  const invite = await db.invite.findUnique({ where: { token } });
  if (!invite || invite.acceptedAt || invite.expiresAt < new Date()) redirect(`/invite/${token}?error=1`);

  let userId = await currentUserId();
  if (!userId) {
    const existing = await db.user.findUnique({ where: { email: invite.email } });
    if (existing) redirect(`/login`);
    const name = String(form.get("name") ?? "").trim();
    const password = String(form.get("password") ?? "");
    if (!name || password.length < 8) redirect(`/invite/${token}?error=1`);
    const user = await db.user.create({ data: { email: invite.email, name, passwordHash: await bcrypt.hash(password, 12) } });
    userId = user.id;
  } else {
    const me = await db.user.findUniqueOrThrow({ where: { id: userId } });
    if (me.email !== invite.email) redirect(`/invite/${token}?error=1`);
  }

  await db.$transaction([
    db.membership.create({
      data: {
        userId, workspaceId: invite.workspaceId, role: invite.role,
        allLocations: invite.locationIds.length === 0,
        allowedLocations: { create: invite.locationIds.map((locationId) => ({ locationId })) },
      },
    }),
    db.invite.update({ where: { id: invite.id }, data: { acceptedAt: new Date() } }),
  ]);
  await audit({ workspaceId: invite.workspaceId, actorId: userId, action: "team.join", entity: "Invite", entityId: invite.id, after: { role: invite.role } });
  await createSession(userId, invite.workspaceId);
  redirect("/app");
}
