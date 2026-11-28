import { randomBytes } from "node:crypto";
import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { requirePermission } from "@/lib/auth/session";
import { authorizationUrl, googleConfigured } from "@/lib/google/oauth";

export async function GET() {
  await requirePermission("google.connect");
  if (!googleConfigured()) return NextResponse.redirect(new URL("/app/locations?google=not_configured", process.env.APP_URL ?? "http://localhost:3000"));
  const state = randomBytes(24).toString("base64url");
  (await cookies()).set("octa_oauth_state", state, { httpOnly: true, sameSite: "lax", path: "/", maxAge: 600, secure: process.env.NODE_ENV === "production" });
  return NextResponse.redirect(authorizationUrl(state));
}
