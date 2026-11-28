import { NextResponse, type NextRequest } from "next/server";
import { db } from "@/lib/db";
import { geoFromHeaders, parseUserAgent, referrerHost, withUtm } from "@/lib/links";

// Public redirect for tracked links. Logs one click (bots flagged), then sends the visitor on.
export async function GET(req: NextRequest, { params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const link = await db.trackedLink.findUnique({ where: { slug }, include: { location: { select: { title: true } } } });
  if (!link) return NextResponse.redirect(new URL("/", req.url), 302);
  const ua = parseUserAgent(req.headers.get("user-agent") ?? "");
  // Archived links keep redirecting (printed QR codes live forever) but stop counting.
  if (!link.archivedAt && req.method === "GET") {
    try {
      await db.linkClick.create({
        data: { linkId: link.id, ...geoFromHeaders(req.headers), device: ua.device, os: ua.os, browser: ua.browser, referrer: referrerHost(req.headers), isBot: ua.isBot },
      });
    } catch (err) {
      console.error("[links] click not recorded", err);
    }
  }
  const res = NextResponse.redirect(withUtm(link, link.location?.title), 302);
  res.headers.set("cache-control", "no-store");
  res.headers.set("x-robots-tag", "noindex");
  return res;
}
