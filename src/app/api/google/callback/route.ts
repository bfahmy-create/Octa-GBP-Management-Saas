import { NextResponse, type NextRequest } from "next/server";
import { cookies } from "next/headers";
import { requirePermission } from "@/lib/auth/session";
import { db } from "@/lib/db";
import { decodeIdToken, exchangeCode } from "@/lib/google/oauth";
import { encrypt } from "@/lib/crypto";
import { audit } from "@/lib/audit";
import { syncWorkspace } from "@/lib/services/sync";

export async function GET(req: NextRequest) {
  const ctx = await requirePermission("google.connect");
  const base = process.env.APP_URL ?? req.nextUrl.origin;
  const jar = await cookies();
  const expected = jar.get("octa_oauth_state")?.value;
  jar.delete("octa_oauth_state");
  const code = req.nextUrl.searchParams.get("code");
  if (!code || !expected || req.nextUrl.searchParams.get("state") !== expected) {
    return NextResponse.redirect(new URL("/app/locations?google=denied", base));
  }

  const tokens = await exchangeCode(code);
  if (!tokens.refresh_token || !tokens.id_token) return NextResponse.redirect(new URL("/app/locations?google=no_refresh_token", base));
  const { sub, email } = decodeIdToken(tokens.id_token);

  const connection = await db.googleConnection.upsert({
    where: { workspaceId_googleSubject: { workspaceId: ctx.workspace.id, googleSubject: sub } },
    create: { workspaceId: ctx.workspace.id, googleSubject: sub, googleEmail: email, scopes: tokens.scope, encryptedRefreshToken: encrypt(tokens.refresh_token) },
    update: { googleEmail: email, scopes: tokens.scope, encryptedRefreshToken: encrypt(tokens.refresh_token), status: "active" },
  });
  // First real connection: leave demo mode and drop sample data.
  if (ctx.workspace.demoMode) {
    await db.location.deleteMany({ where: { workspaceId: ctx.workspace.id, connectionId: null } });
    await db.workspace.update({ where: { id: ctx.workspace.id }, data: { demoMode: false } });
  }
  await audit({ workspaceId: ctx.workspace.id, actorId: ctx.user.id, action: "google.connect", entity: "GoogleConnection", entityId: connection.id, after: { email } });
  try {
    await syncWorkspace(ctx.workspace.id);
  } catch (err) {
    console.error("[google] first sync failed", err);
    return NextResponse.redirect(new URL("/app/locations?google=sync_error", base));
  }
  return NextResponse.redirect(new URL("/app/locations?google=connected", base));
}
