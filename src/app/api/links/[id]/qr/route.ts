import QRCode from "qrcode";
import { NextResponse, type NextRequest } from "next/server";
import { requireCtx } from "@/lib/auth/session";
import { db } from "@/lib/db";
import { canAccessLocation } from "@/lib/rbac";
import { shortUrl } from "@/lib/links";

/** QR code for a tracked link: ?format=svg (default) or png, ?download=1 to save. */
export async function GET(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const ctx = await requireCtx();
  const { id } = await params;
  const link = await db.trackedLink.findFirst({ where: { id, workspaceId: ctx.workspace.id } });
  if (!link || (link.locationId && !canAccessLocation(ctx.scope, link.locationId))) return new NextResponse("Not found", { status: 404 });
  const url = shortUrl(link.slug);
  const format = req.nextUrl.searchParams.get("format") === "png" ? "png" : "svg";
  const download = req.nextUrl.searchParams.get("download") === "1";
  const name = `qr-${link.slug}.${format}`;
  const headers: Record<string, string> = { "cache-control": "private, max-age=3600", ...(download ? { "content-disposition": `attachment; filename="${name}"` } : {}) };
  if (format === "png") {
    const buf = await QRCode.toBuffer(url, { type: "png", width: 1024, margin: 2, errorCorrectionLevel: "M" });
    return new NextResponse(new Uint8Array(buf), { headers: { ...headers, "content-type": "image/png" } });
  }
  const svg = await QRCode.toString(url, { type: "svg", margin: 2, errorCorrectionLevel: "M" });
  return new NextResponse(svg, { headers: { ...headers, "content-type": "image/svg+xml" } });
}
