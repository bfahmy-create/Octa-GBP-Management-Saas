// Called by a scheduler (Vercel Cron, GitHub Actions, or the worker) every 15 minutes:
//   curl -H "authorization: Bearer $CRON_SECRET" https://app.example.com/api/cron
import { NextResponse, type NextRequest } from "next/server";
import { db } from "@/lib/db";
import { syncWorkspace } from "@/lib/services/sync";
import { publishDue } from "@/lib/services/publish";

export async function GET(req: NextRequest) {
  const secret = process.env.CRON_SECRET;
  if (!secret || req.headers.get("authorization") !== `Bearer ${secret}`) return new NextResponse("Unauthorized", { status: 401 });
  await publishDue();
  const workspaces = await db.workspace.findMany({
    where: { demoMode: false, subscription: { status: { in: ["TRIALING", "ACTIVE"] } } },
    select: { id: true },
  });
  const results: Record<string, unknown> = {};
  for (const w of workspaces) {
    try {
      results[w.id] = await syncWorkspace(w.id);
    } catch (err) {
      results[w.id] = { error: String(err) };
    }
  }
  // Expire trials.
  await db.subscription.updateMany({ where: { status: "TRIALING", trialEndsAt: { lt: new Date() } }, data: { status: "EXPIRED" } });
  return NextResponse.json({ ok: true, workspaces: workspaces.length, results });
}
