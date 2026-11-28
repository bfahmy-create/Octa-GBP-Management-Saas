import "server-only";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { SignJWT, jwtVerify } from "jose";
import { db } from "@/lib/db";
import type { AccessScope, Permission, Role } from "@/lib/rbac";
import { can } from "@/lib/rbac";

const SESSION_COOKIE = "octa_session";
const WORKSPACE_COOKIE = "octa_ws";
const MAX_AGE = 60 * 60 * 24 * 30;

function secret() {
  const s = process.env.AUTH_SECRET;
  if (!s) throw new Error("AUTH_SECRET is not set");
  return new TextEncoder().encode(s);
}

export async function createSession(userId: string, workspaceId?: string) {
  const token = await new SignJWT({ sub: userId })
    .setProtectedHeader({ alg: "HS256" })
    .setIssuedAt()
    .setExpirationTime(`${MAX_AGE}s`)
    .sign(secret());
  const jar = await cookies();
  const opts = { httpOnly: true, sameSite: "lax" as const, secure: process.env.NODE_ENV === "production", path: "/", maxAge: MAX_AGE };
  jar.set(SESSION_COOKIE, token, opts);
  if (workspaceId) jar.set(WORKSPACE_COOKIE, workspaceId, opts);
}

export async function destroySession() {
  const jar = await cookies();
  jar.delete(SESSION_COOKIE);
  jar.delete(WORKSPACE_COOKIE);
}

export async function currentUserId(): Promise<string | null> {
  const token = (await cookies()).get(SESSION_COOKIE)?.value;
  if (!token) return null;
  try {
    const { payload } = await jwtVerify(token, secret());
    return typeof payload.sub === "string" ? payload.sub : null;
  } catch {
    return null;
  }
}

export interface Ctx {
  user: { id: string; name: string; email: string; locale: string; timeZone: string };
  workspace: { id: string; name: string; currency: string; timeZone: string; demoMode: boolean; isAgency: boolean; defaultLocale: string };
  membershipId: string;
  role: Role;
  scope: AccessScope;
}

/** Loads the signed-in user + active workspace or redirects to /login. */
export async function requireCtx(): Promise<Ctx> {
  const userId = await currentUserId();
  if (!userId) redirect("/login");
  const wsId = (await cookies()).get(WORKSPACE_COOKIE)?.value;
  const membership = await db.membership.findFirst({
    where: { userId, ...(wsId ? { workspaceId: wsId } : {}) },
    include: { user: true, workspace: true, allowedLocations: true },
    orderBy: { createdAt: "asc" },
  });
  if (!membership) redirect("/login");
  const { user, workspace } = membership;
  return {
    user: { id: user.id, name: user.name, email: user.email, locale: user.locale, timeZone: user.timeZone },
    workspace: {
      id: workspace.id, name: workspace.name, currency: workspace.currency, timeZone: workspace.timeZone,
      demoMode: workspace.demoMode, isAgency: workspace.isAgency, defaultLocale: workspace.defaultLocale,
    },
    membershipId: membership.id,
    role: membership.role as Role,
    scope: {
      role: membership.role as Role,
      allLocations: membership.allLocations,
      locationIds: membership.allowedLocations.map((l) => l.locationId),
    },
  };
}

export async function requirePermission(permission: Permission): Promise<Ctx> {
  const ctx = await requireCtx();
  // Pages and server actions both land back on the dashboard instead of erroring.
  if (!can(ctx.role, permission)) redirect("/app?denied=" + encodeURIComponent(permission));
  return ctx;
}

export async function switchWorkspace(workspaceId: string) {
  (await cookies()).set(WORKSPACE_COOKIE, workspaceId, { httpOnly: true, sameSite: "lax", path: "/", maxAge: MAX_AGE });
}
