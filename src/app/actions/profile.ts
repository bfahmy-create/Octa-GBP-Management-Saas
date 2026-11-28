"use server";
// Edit a branch's Google profile from OctaPlaces: description, phone, website, opening status,
// weekly hours, holiday hours and the booking link. Saved locally and pushed to Google.

import type { Prisma } from "@prisma/client";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { db } from "@/lib/db";
import { requirePermission } from "@/lib/auth/session";
import { canAccessLocation } from "@/lib/rbac";
import { audit } from "@/lib/audit";
import { gbpClientFor, WEEKDAYS, type HoursPeriod, type LocationPatch, type SpecialHours } from "@/lib/google/client";
import { newSlug, shortUrl } from "@/lib/links";

const TIME = /^([01]\d|2[0-3]):[0-5]\d$|^24:00$/;
const DATE = /^\d{4}-\d{2}-\d{2}$/;

async function load(locationId: string) {
  const ctx = await requirePermission("locations.edit");
  if (!canAccessLocation(ctx.scope, locationId)) throw new Error("Forbidden");
  const loc = await db.location.findFirstOrThrow({ where: { id: locationId, workspaceId: ctx.workspace.id }, include: { connection: true } });
  const client = gbpClientFor({ demoMode: ctx.workspace.demoMode, encryptedRefreshToken: loc.connection?.encryptedRefreshToken });
  return { ctx, loc, client };
}

export async function saveProfileAction(locationId: string, form: FormData) {
  const { ctx, loc, client } = await load(locationId);
  const description = String(form.get("description") ?? "").trim().slice(0, 750);
  const phone = String(form.get("phone") ?? "").trim().slice(0, 40);
  const websiteUrl = String(form.get("websiteUrl") ?? "").trim();
  const bookingUrl = String(form.get("bookingUrl") ?? "").trim();
  const openStatus = form.get("openStatus") === "CLOSED_TEMPORARILY" ? "CLOSED_TEMPORARILY" : "OPEN";
  if ((websiteUrl && !/^https?:\/\//i.test(websiteUrl)) || (bookingUrl && !/^https?:\/\//i.test(bookingUrl))) {
    redirect(`/app/locations/${locationId}?error=url`);
  }

  const regularHours: HoursPeriod[] = [];
  for (const day of WEEKDAYS) {
    if (form.get(`${day}.closed`) === "on") continue;
    const open = String(form.get(`${day}.open`) ?? "");
    const close = String(form.get(`${day}.close`) ?? "");
    if (TIME.test(open) && TIME.test(close)) regularHours.push({ day, open, close });
  }

  const specialHours: SpecialHours[] = [];
  const existing = (loc.specialHours as unknown as SpecialHours[] | null) ?? [];
  existing.forEach((s, i) => { if (form.get(`special.${i}.remove`) !== "on") specialHours.push(s); });
  const newDate = String(form.get("special.new.date") ?? "");
  if (DATE.test(newDate)) {
    const closed = form.get("special.new.closed") === "on";
    const open = String(form.get("special.new.open") ?? "");
    const close = String(form.get("special.new.close") ?? "");
    specialHours.push(closed || !TIME.test(open) || !TIME.test(close) ? { date: newDate, closed: true } : { date: newDate, closed: false, open, close });
  }
  specialHours.sort((a, b) => a.date.localeCompare(b.date));

  const patch: LocationPatch = {};
  if (description !== (loc.description ?? "")) patch.description = description;
  if (phone !== (loc.phone ?? "")) patch.phone = phone;
  if (websiteUrl !== (loc.websiteUrl ?? "")) patch.websiteUrl = websiteUrl;
  if (openStatus !== (loc.openStatus ?? "OPEN")) patch.openStatus = openStatus;
  if (JSON.stringify(regularHours) !== JSON.stringify(loc.regularHours ?? [])) patch.regularHours = regularHours;
  if (JSON.stringify(specialHours) !== JSON.stringify(existing)) patch.specialHours = specialHours;

  try {
    if (loc.googleLocationName) {
      await client.updateLocation(loc.googleLocationName, patch);
      if (bookingUrl && bookingUrl !== (loc.bookingUrl ?? "")) await client.setBookingLink(loc.googleLocationName, bookingUrl);
    }
  } catch (err) {
    console.error("[profile] Google update failed", err);
    redirect(`/app/locations/${locationId}?error=google`);
  }

  await db.location.update({
    where: { id: locationId },
    data: {
      description: description || null, phone: phone || null, websiteUrl: websiteUrl || null, bookingUrl: bookingUrl || null, openStatus,
      regularHours: regularHours as unknown as Prisma.InputJsonValue, specialHours: specialHours as unknown as Prisma.InputJsonValue,
      hasHours: regularHours.length > 0, hasSpecialHours: specialHours.length > 0,
    },
  });
  await audit({ workspaceId: ctx.workspace.id, actorId: ctx.user.id, action: "location.update", entity: "Location", entityId: locationId, after: { fields: Object.keys(patch), bookingUrl: bookingUrl || null } });
  revalidatePath(`/app/locations/${locationId}`);
  redirect(`/app/locations/${locationId}?saved=1`);
}

/** Replaces the website on Google with a tracked short link to the same site, so profile clicks get hour, city and device data. */
export async function trackWebsiteAction(locationId: string) {
  const { ctx, loc, client } = await load(locationId);
  if (!loc.websiteUrl || loc.websiteUrl.includes("/l/")) redirect(`/app/locations/${locationId}?error=nolink`);
  const link = await db.trackedLink.create({
    data: {
      workspaceId: ctx.workspace.id, locationId, slug: newSlug(), source: "google_profile", destinationKind: "website",
      destinationUrl: loc.websiteUrl, createdById: ctx.user.id, label: `${loc.title} · Google profile website`,
    },
  });
  const url = shortUrl(link.slug);
  try {
    if (loc.googleLocationName) await client.updateLocation(loc.googleLocationName, { websiteUrl: url });
  } catch (err) {
    console.error("[profile] Google update failed", err);
    await db.trackedLink.delete({ where: { id: link.id } });
    redirect(`/app/locations/${locationId}?error=google`);
  }
  await db.location.update({ where: { id: locationId }, data: { websiteUrl: url } });
  await audit({ workspaceId: ctx.workspace.id, actorId: ctx.user.id, action: "location.trackWebsite", entity: "Location", entityId: locationId, after: { websiteUrl: url, destination: loc.websiteUrl } });
  redirect(`/app/locations/${locationId}?saved=1`);
}
