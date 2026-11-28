"use server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { db } from "@/lib/db";
import { requirePermission } from "@/lib/auth/session";
import { canAccessLocation } from "@/lib/rbac";
import { audit } from "@/lib/audit";
import { DESTINATION_KINDS, LINK_SOURCES, newSlug, type DestinationKind, type LinkSource } from "@/lib/links";

async function uniqueSlug() {
  for (let i = 0; i < 5; i++) {
    const slug = newSlug();
    if (!(await db.trackedLink.findUnique({ where: { slug } }))) return slug;
  }
  return newSlug(10);
}

function destinationFor(kind: DestinationKind, loc: { websiteUrl: string | null; newReviewUri: string | null; mapsUri: string | null; bookingUrl: string | null } | null, custom: string) {
  if (kind === "custom") return /^https?:\/\//i.test(custom) ? custom : null;
  if (!loc) return null;
  return { website: loc.websiteUrl, review: loc.newReviewUri, maps: loc.mapsUri, booking: loc.bookingUrl }[kind] ?? null;
}

/**
 * Creates one link for every chosen branch x source pair (unlimited). Branch-less links are allowed
 * for custom destinations. Returns to the list with a summary.
 */
export async function createLinksAction(form: FormData) {
  const ctx = await requirePermission("links.manage");
  const kind = String(form.get("destinationKind") ?? "website") as DestinationKind;
  if (!DESTINATION_KINDS.includes(kind)) throw new Error("Bad destination");
  const custom = String(form.get("customUrl") ?? "").trim();
  const sources = form.getAll("sources").map(String).filter((s): s is LinkSource => (LINK_SOURCES as readonly string[]).includes(s));
  const label = String(form.get("label") ?? "").trim().slice(0, 120);
  const campaign = String(form.get("campaign") ?? "").trim().slice(0, 80) || null;
  const addUtm = form.get("addUtm") === "on";
  const locationIds = form.getAll("locationIds").map(String).filter((id) => canAccessLocation(ctx.scope, id));
  if (!sources.length) redirect("/app/links?error=sources");

  const locations = locationIds.length
    ? await db.location.findMany({ where: { workspaceId: ctx.workspace.id, id: { in: locationIds } } })
    : [];
  const targets: (typeof locations[number] | null)[] = locations.length ? locations : kind === "custom" ? [null] : [];
  if (!targets.length) redirect("/app/links?error=branches");

  let created = 0;
  let skipped = 0;
  for (const loc of targets) {
    const destinationUrl = destinationFor(kind, loc, custom);
    if (!destinationUrl) { skipped += sources.length; continue; }
    for (const source of sources) {
      await db.trackedLink.create({
        data: {
          workspaceId: ctx.workspace.id, locationId: loc?.id ?? null, slug: await uniqueSlug(), source, destinationKind: kind,
          destinationUrl, campaign, addUtm, createdById: ctx.user.id,
          label: label || [loc?.title, source.replace("_", " ")].filter(Boolean).join(" · "),
        },
      });
      created++;
    }
  }
  await audit({ workspaceId: ctx.workspace.id, actorId: ctx.user.id, action: "links.create", entity: "TrackedLink", after: { created, skipped, kind, sources } });
  revalidatePath("/app/links");
  redirect(`/app/links?created=${created}&skipped=${skipped}`);
}

export async function archiveLinkAction(id: string, archive: boolean) {
  const ctx = await requirePermission("links.manage");
  const link = await db.trackedLink.findFirstOrThrow({ where: { id, workspaceId: ctx.workspace.id } });
  if (link.locationId && !canAccessLocation(ctx.scope, link.locationId)) throw new Error("Forbidden");
  await db.trackedLink.update({ where: { id }, data: { archivedAt: archive ? new Date() : null } });
  revalidatePath(`/app/links/${id}`);
  revalidatePath("/app/links");
}

export async function updateLinkAction(id: string, form: FormData) {
  const ctx = await requirePermission("links.manage");
  const link = await db.trackedLink.findFirstOrThrow({ where: { id, workspaceId: ctx.workspace.id } });
  if (link.locationId && !canAccessLocation(ctx.scope, link.locationId)) throw new Error("Forbidden");
  const destinationUrl = String(form.get("destinationUrl") ?? "").trim();
  if (!/^https?:\/\//i.test(destinationUrl)) redirect(`/app/links/${id}?error=url`);
  await db.trackedLink.update({
    where: { id },
    data: {
      label: String(form.get("label") ?? link.label).trim().slice(0, 120) || link.label,
      destinationUrl,
      campaign: String(form.get("campaign") ?? "").trim().slice(0, 80) || null,
      addUtm: form.get("addUtm") === "on",
    },
  });
  await audit({ workspaceId: ctx.workspace.id, actorId: ctx.user.id, action: "links.update", entity: "TrackedLink", entityId: id, before: { destinationUrl: link.destinationUrl }, after: { destinationUrl } });
  redirect(`/app/links/${id}?saved=1`);
}

/** One-click QR/short link for a branch's review, maps, website or booking link. */
export async function quickLinkAction(locationId: string, kind: DestinationKind, source: LinkSource) {
  const ctx = await requirePermission("links.manage");
  if (!canAccessLocation(ctx.scope, locationId)) throw new Error("Forbidden");
  const loc = await db.location.findFirstOrThrow({ where: { id: locationId, workspaceId: ctx.workspace.id } });
  const destinationUrl = destinationFor(kind, loc, "");
  if (!destinationUrl) redirect(`/app/locations/${locationId}?error=nolink`);
  const link = await db.trackedLink.create({
    data: {
      workspaceId: ctx.workspace.id, locationId, slug: await uniqueSlug(), source, destinationKind: kind, destinationUrl,
      addUtm: true, createdById: ctx.user.id, label: `${loc.title} · ${kind} · ${source.replace("_", " ")}`,
    },
  });
  redirect(`/app/links/${link.id}`);
}
