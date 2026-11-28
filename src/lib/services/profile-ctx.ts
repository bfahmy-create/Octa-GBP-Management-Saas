import "server-only";
import { db } from "@/lib/db";
import { requirePermission } from "@/lib/auth/session";
import { canAccessLocation, type Permission } from "@/lib/rbac";
import { gbpClientFor } from "@/lib/google/client";
import { profileApiFor } from "@/lib/google/profile-api";

/** Loads a branch the signed-in user may edit, plus Google clients for it. */
export async function loadEditableLocation(locationId: string, permission: Permission = "locations.edit") {
  const ctx = await requirePermission(permission);
  if (!canAccessLocation(ctx.scope, locationId)) throw new Error("Forbidden");
  const loc = await db.location.findFirstOrThrow({ where: { id: locationId, workspaceId: ctx.workspace.id }, include: { connection: true } });
  const auth = { demoMode: ctx.workspace.demoMode, encryptedRefreshToken: loc.connection?.encryptedRefreshToken };
  return { ctx, loc, client: gbpClientFor(auth), api: profileApiFor(auth) };
}
