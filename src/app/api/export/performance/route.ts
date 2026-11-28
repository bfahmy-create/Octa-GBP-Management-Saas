import { NextResponse, type NextRequest } from "next/server";
import { requirePermission } from "@/lib/auth/session";
import { db } from "@/lib/db";
import { locationFilter } from "@/lib/rbac";
import { DAILY_METRICS } from "@/lib/google/client";

/** Daily Performance API values as CSV: one row per branch and day, one column per metric. */
export async function GET(req: NextRequest) {
  const ctx = await requirePermission("reports.view");
  const loc = req.nextUrl.searchParams.get("loc");
  const days = Math.min(550, Math.max(1, Number(req.nextUrl.searchParams.get("days")) || 30));
  const locations = await db.location.findMany({
    where: { workspaceId: ctx.workspace.id, ...locationFilter(ctx.scope), ...(loc ? { id: loc } : {}) },
    select: { id: true, title: true },
  });
  const rows = await db.locationDailyMetric.findMany({
    where: { locationId: { in: locations.map((l) => l.id) }, date: { gte: new Date(Date.now() - (days + 3) * 86_400_000) } },
    orderBy: [{ locationId: "asc" }, { date: "asc" }],
  });
  const title = new Map(locations.map((l) => [l.id, l.title]));
  const grid = new Map<string, Record<string, number>>();
  for (const r of rows) {
    const key = `${r.locationId}|${r.date.toISOString().slice(0, 10)}`;
    if (!grid.has(key)) grid.set(key, {});
    grid.get(key)![r.metric] = r.value;
  }
  const esc = (s: string) => `"${s.replace(/"/g, '""')}"`;
  const lines = [["branch", "date", ...DAILY_METRICS.map((m) => m.toLowerCase())].join(",")];
  for (const [key, values] of grid) {
    const [id, date] = key.split("|");
    lines.push([esc(title.get(id) ?? id), date, ...DAILY_METRICS.map((m) => values[m] ?? 0)].join(","));
  }
  return new NextResponse("﻿" + lines.join("\n"), {
    headers: { "content-type": "text/csv; charset=utf-8", "content-disposition": `attachment; filename="octaplaces-performance-${days}d.csv"` },
  });
}
