// Bulk publishing: one post or photo set to one, several or all selected branches,
// each scheduled at the same wall-clock time in its own time zone.

import { db } from "@/lib/db";
import { gbpClientFor } from "@/lib/google/client";
import { zonedWallTimeToUtc } from "@/lib/time";
import { audit } from "@/lib/audit";
import { notify } from "./notify";
import { newSlug, shortUrl } from "@/lib/links";

export async function createBulkPost(args: {
  workspaceId: string;
  userId: string;
  type: "PHOTO" | "UPDATE" | "OFFER" | "EVENT";
  summary?: string;
  mediaUrls: string[];
  photoCategory?: string;
  ctaType?: string;
  ctaUrl?: string;
  /** Give each branch its own tracked short link for the button, so clicks are counted per post and branch. */
  trackCta?: boolean;
  locationIds: string[];
  scheduleLocal?: string; // "2026-12-01T10:00" or empty = now
}) {
  const locations = await db.location.findMany({ where: { workspaceId: args.workspaceId, id: { in: args.locationIds } } });
  if (!locations.length) throw new Error("Select at least one location");
  const post = await db.post.create({
    data: {
      workspaceId: args.workspaceId, type: args.type, summary: args.summary, mediaUrls: args.mediaUrls,
      photoCategory: args.photoCategory, ctaType: args.ctaType, ctaUrl: args.ctaUrl, createdById: args.userId,
      scheduleLocal: args.scheduleLocal || null, status: args.scheduleLocal ? "SCHEDULED" : "PUBLISHING",
      targets: {
        create: locations.map((l) => ({
          locationId: l.id,
          publishAt: args.scheduleLocal ? zonedWallTimeToUtc(args.scheduleLocal, l.timeZone) : new Date(),
        })),
      },
    },
  });
  if (args.trackCta && args.ctaUrl && /^https?:\/\//.test(args.ctaUrl) && args.type !== "PHOTO") {
    const targets = await db.postTarget.findMany({ where: { postId: post.id }, include: { location: true } });
    for (const target of targets) {
      const link = await db.trackedLink.create({
        data: {
          workspaceId: args.workspaceId, locationId: target.locationId, postId: post.id, slug: newSlug(9), source: "google_post",
          destinationKind: "custom", destinationUrl: args.ctaUrl, createdById: args.userId,
          label: `${(args.summary ?? args.type).slice(0, 40)} · ${target.location.title}`,
        },
      });
      await db.postTarget.update({ where: { id: target.id }, data: { ctaUrl: shortUrl(link.slug) } });
    }
  }
  await audit({ workspaceId: args.workspaceId, actorId: args.userId, action: "post.create", entity: "Post", entityId: post.id, after: { type: args.type, locations: locations.length, scheduleLocal: args.scheduleLocal ?? null } });
  if (!args.scheduleLocal) await publishDue(post.id);
  return post;
}

/** Publish every target of a post whose time has come. Called immediately or by the worker. */
export async function publishDue(postId?: string) {
  const targets = await db.postTarget.findMany({
    where: { status: "PENDING", publishAt: { lte: new Date() }, ...(postId ? { postId } : {}) },
    include: { post: { include: { workspace: true } }, location: { include: { connection: true } } },
  });
  for (const t of targets) {
    const { post, location } = t;
    const client = gbpClientFor({ demoMode: post.workspace.demoMode, encryptedRefreshToken: location.connection?.encryptedRefreshToken });
    try {
      let externalId: string;
      if (post.type === "PHOTO") {
        const ids: string[] = [];
        for (const url of post.mediaUrls) ids.push(await client.uploadPhoto(location.googleAccountName!, location.googleLocationName!, { sourceUrl: url, category: post.photoCategory ?? undefined }));
        externalId = ids.join(",");
        await db.location.update({ where: { id: location.id }, data: { photoCount: { increment: post.mediaUrls.length }, lastPhotoAt: new Date() } });
      } else {
        externalId = await client.createPost(location.googleAccountName!, location.googleLocationName!, {
          languageCode: location.languageCode,
          summary: post.summary ?? "",
          topicType: post.type === "UPDATE" ? "STANDARD" : post.type,
          mediaUrls: post.mediaUrls,
          ctaType: post.ctaType ?? undefined,
          ctaUrl: t.ctaUrl ?? post.ctaUrl ?? undefined,
        });
        await db.location.update({ where: { id: location.id }, data: { lastPostAt: new Date() } });
      }
      await db.postTarget.update({ where: { id: t.id }, data: { status: "PUBLISHED", externalId, error: null } });
    } catch (err) {
      await db.postTarget.update({ where: { id: t.id }, data: { status: "FAILED", error: String(err).slice(0, 500) } });
      await notify({ workspaceId: post.workspaceId, event: "POST_FAILED", locationId: location.id, title: `Post failed at ${location.title}`, body: String(err).slice(0, 200), link: `/app/posts` });
    }
  }
  const postIds = postId ? [postId] : [...new Set(targets.map((t) => t.postId))];
  for (const id of postIds) await rollupPostStatus(id);
}

async function rollupPostStatus(postId: string) {
  const ts = await db.postTarget.findMany({ where: { postId } });
  const pending = ts.some((t) => t.status === "PENDING");
  const ok = ts.filter((t) => t.status === "PUBLISHED").length;
  const failed = ts.filter((t) => t.status === "FAILED").length;
  const status = pending ? (ok || failed ? "PUBLISHING" : "SCHEDULED") : failed === 0 ? "PUBLISHED" : ok === 0 ? "FAILED" : "PARTIAL";
  await db.post.update({ where: { id: postId }, data: { status } });
}
