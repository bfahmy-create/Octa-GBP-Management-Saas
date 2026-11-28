import "server-only";
import { redirect } from "next/navigation";
import { db } from "@/lib/db";
import { currentUserId } from "./session";

/** Emails in PLATFORM_ADMIN_EMAILS (comma separated) are platform admins even before the flag is set. */
function envAdmins(): string[] {
  return (process.env.PLATFORM_ADMIN_EMAILS ?? "").split(",").map((e) => e.trim().toLowerCase()).filter(Boolean);
}

export function isPlatformAdmin(user: { email: string; isPlatformAdmin: boolean } | null | undefined): boolean {
  return !!user && (user.isPlatformAdmin || envAdmins().includes(user.email.toLowerCase()));
}

export async function currentPlatformAdmin() {
  const id = await currentUserId();
  if (!id) return null;
  const user = await db.user.findUnique({ where: { id } });
  return isPlatformAdmin(user) ? user : null;
}

/** For /admin pages and actions. Non-admins get a 404-style redirect to the app. */
export async function requirePlatformAdmin() {
  const id = await currentUserId();
  if (!id) redirect("/login");
  const user = await db.user.findUnique({ where: { id } });
  if (!isPlatformAdmin(user)) redirect("/app");
  return user!;
}

export async function platformAudit(actorId: string, action: string, data: { workspaceId?: string; before?: unknown; after?: unknown } = {}) {
  await db.platformAuditLog.create({
    data: {
      actorId, action, workspaceId: data.workspaceId,
      before: data.before === undefined ? undefined : JSON.parse(JSON.stringify(data.before)),
      after: data.after === undefined ? undefined : JSON.parse(JSON.stringify(data.after)),
    },
  });
}
