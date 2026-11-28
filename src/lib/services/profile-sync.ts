// Pulls the parts of a Google profile that live outside the location record: attributes,
// photos, food menus, action links (book/order/reserve), Voice of Merchant state and
// Google-suggested edits. Runs at most hourly per branch (demo data: once).

import { Prisma } from "@prisma/client";
import { db } from "@/lib/db";
import type { ProfileApi } from "@/lib/google/profile-api";
import type { AttributeValue, HoursPeriod } from "@/lib/google/types";

const HOUR = 3_600_000;

export function attributeIsSet(v: AttributeValue) {
  if (v.type === "BOOL") return v.bool !== undefined;
  if (v.type === "ENUM") return Boolean(v.enumValue);
  if (v.type === "URL") return Boolean(v.uris?.length);
  return Boolean(v.set?.length);
}

const json = (v: unknown) => v as Prisma.InputJsonValue;

export async function syncProfileExtras(locationId: string, api: ProfileApi, opts: { demo: boolean; hasGoogleUpdates?: boolean; force?: boolean }) {
  const loc = await db.location.findUniqueOrThrow({ where: { id: locationId } });
  if (!loc.googleLocationName || !loc.googleAccountName) return;
  if (!opts.force && loc.profileSyncedAt && (opts.demo || Date.now() - loc.profileSyncedAt.getTime() < HOUR)) return;
  const name = loc.googleLocationName;
  const account = loc.googleAccountName;
  const data: Prisma.LocationUpdateInput = { profileSyncedAt: new Date() };

  await step("attributes", async () => {
    const attrs = await api.getAttributes(name);
    data.attributes = json(attrs);
    data.attributesCount = attrs.filter(attributeIsSet).length;
  });
  await step("media", async () => {
    const media = await api.listMedia(account, name);
    await syncMedia(locationId, media);
    const owner = media.filter((m) => m.source === "OWNER");
    data.photoCount = owner.length;
    const last = owner.map((m) => (m.createTime ? Date.parse(m.createTime) : 0)).sort((a, b) => b - a)[0];
    if (last) data.lastPhotoAt = new Date(last);
  });
  if (loc.canHaveFoodMenus) {
    await step("food menus", async () => {
      data.foodMenu = json(await api.getFoodMenus(account, name));
    });
  }
  await step("action links", async () => {
    const links = await api.listActionLinks(name);
    data.actionLinks = json(links);
    data.bookingUrl = links.find((l) => l.type === "APPOINTMENT")?.uri ?? null;
  });
  await step("voice of merchant", async () => {
    data.voiceOfMerchant = json(await api.voiceOfMerchant(name));
  });
  if (opts.hasGoogleUpdates) {
    await step("google suggestions", async () => {
      const hours = (loc.regularHours as unknown as HoursPeriod[] | null) ?? [];
      const suggestions = await api.googleSuggestions(name, {
        title: loc.title, phone: loc.phone ?? "", websiteUrl: loc.websiteUrl ?? "", description: loc.description ?? "",
        address: loc.address ?? "", primaryCategory: loc.primaryCategory ?? "",
        regularHours: hours.map((p) => `${p.day.slice(0, 3)} ${p.open}-${p.close}`).join(", "),
      });
      const open = await db.guardianEvent.findFirst({ where: { locationId, kind: "GOOGLE_UPDATE", resolvedAt: null } });
      if (open) await db.guardianEvent.update({ where: { id: open.id }, data: { details: json({ fields: suggestions }) } });
    });
  }
  await db.location.update({ where: { id: locationId }, data });
}

export async function syncMedia(locationId: string, media: Awaited<ReturnType<ProfileApi["listMedia"]>>) {
  for (const m of media) {
    const row = {
      source: m.source, format: m.format, category: m.category ?? null, url: m.url, thumbnailUrl: m.thumbnailUrl ?? null,
      description: m.description ?? null, takenAt: m.createTime ? new Date(m.createTime) : null,
    };
    await db.locationMedia.upsert({ where: { locationId_googleName: { locationId, googleName: m.name } }, create: { locationId, googleName: m.name, ...row }, update: row });
  }
  await db.locationMedia.deleteMany({ where: { locationId, googleName: { notIn: media.map((m) => m.name) } } });
}

async function step(what: string, fn: () => Promise<void>) {
  try {
    await fn();
  } catch (err) {
    console.error(`[profile-sync] ${what} failed`, err);
  }
}
