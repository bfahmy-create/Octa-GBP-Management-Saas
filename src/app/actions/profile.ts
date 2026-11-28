"use server";
// Edit a branch's Google profile from OctaPlaces: name, categories, description, opening date,
// phones, website, status, address and service areas, weekly/extra/holiday hours and the
// action links (book, order, reserve...). Saved locally and pushed to Google.

import { Prisma } from "@prisma/client";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { db } from "@/lib/db";
import { audit } from "@/lib/audit";
import { WEEKDAYS, type HoursPeriod, type LocationPatch, type SpecialHours } from "@/lib/google/client";
import { ACTION_LINK_TYPES, type ActionLink, type Category, type MoreHours, type PostalAddress, type ServiceArea, type GoogleSuggestion } from "@/lib/google/types";
import { searchPlaces, type PlaceSuggestion } from "@/lib/google/places";
import { loadEditableLocation as load } from "@/lib/services/profile-ctx";
import { newSlug, shortUrl } from "@/lib/links";

const TIME = /^([01]\d|2[0-3]):[0-5]\d$|^24:00$/;
const DATE = /^\d{4}-\d{2}-\d{2}$/;
const URL_RE = /^https?:\/\//i;
const str = (form: FormData, k: string, max = 500) => String(form.get(k) ?? "").trim().slice(0, max);
const json = (v: unknown) => v as Prisma.InputJsonValue;
/** Order-insensitive deep compare that treats missing, undefined, null and "" alike. */
function canon(v: unknown): unknown {
  if (Array.isArray(v)) return v.map(canon);
  if (v && typeof v === "object") {
    return Object.fromEntries(Object.entries(v as Record<string, unknown>).filter(([, x]) => x !== undefined && x !== null && x !== "").sort(([a], [b]) => a.localeCompare(b)).map(([k, x]) => [k, canon(x)]));
  }
  return v ?? null;
}
const same = (a: unknown, b: unknown) => JSON.stringify(canon(a)) === JSON.stringify(canon(b));

const byDay = (h: HoursPeriod[] | null | undefined) => [...(h ?? [])].sort((a, b) => WEEKDAYS.indexOf(a.day) - WEEKDAYS.indexOf(b.day) || a.open.localeCompare(b.open));
const sameHours = (a: HoursPeriod[] | null | undefined, b: HoursPeriod[] | null | undefined) => same(byDay(a), byDay(b));

function readWeek(form: FormData, prefix: string): HoursPeriod[] {
  const out: HoursPeriod[] = [];
  for (const day of WEEKDAYS) {
    if (form.get(`${prefix}${day}.closed`) === "on") continue;
    const open = String(form.get(`${prefix}${day}.open`) ?? "");
    const close = String(form.get(`${prefix}${day}.close`) ?? "");
    if (TIME.test(open) && TIME.test(close)) out.push({ day, open, close });
  }
  return out;
}

function parseJson<T>(raw: FormDataEntryValue | null, fallback: T): T {
  try {
    return raw ? (JSON.parse(String(raw)) as T) : fallback;
  } catch {
    return fallback;
  }
}

export async function saveProfileAction(locationId: string, form: FormData) {
  const { ctx, loc, client, api } = await load(locationId);
  const back = (q: string) => redirect(`/app/locations/${locationId}?${q}`);

  // Business basics
  const title = str(form, "title", 120) || loc.title;
  const storeCode = str(form, "storeCode", 64);
  const labels = str(form, "labels", 600).split(",").map((l) => l.trim().slice(0, 50)).filter(Boolean).slice(0, 10);
  const description = str(form, "description", 750);
  const openingDate = /^\d{4}-\d{2}$/.test(str(form, "openingDate")) ? str(form, "openingDate") : "";
  const cats = parseJson<{ primary?: Category; additional?: Category[] }>(form.get("categories"), {});
  const primary = cats.primary?.id?.startsWith("categories/") ? cats.primary : undefined;
  const additional = (cats.additional ?? []).filter((c) => c.id?.startsWith("categories/") && c.id !== primary?.id).slice(0, 9);

  // Contact
  const phone = str(form, "phone", 40);
  const additionalPhones = [str(form, "phone2", 40), str(form, "phone3", 40)].filter(Boolean);
  const websiteUrl = str(form, "websiteUrl", 2000);
  const status = String(form.get("openStatus"));
  const openStatus = (["OPEN", "CLOSED_TEMPORARILY", "CLOSED_PERMANENTLY"].includes(status) ? status : "OPEN") as NonNullable<LocationPatch["openStatus"]>;

  // Address and service area
  const showAddress = form.get("showAddress") === "on";
  const addressLines = [str(form, "addr.line1", 200), str(form, "addr.line2", 200)].filter(Boolean);
  const regionCode = str(form, "addr.country", 2).toUpperCase();
  const address: PostalAddress | null = showAddress && regionCode && addressLines.length
    ? { regionCode, addressLines, locality: str(form, "addr.city", 100) || undefined, administrativeArea: str(form, "addr.area", 100) || undefined, postalCode: str(form, "addr.postal", 20) || undefined }
    : null;
  const oldArea = (loc.serviceArea as unknown as ServiceArea | null) ?? null;
  const places = [
    ...(oldArea?.places ?? []).filter((_, i) => form.get(`area.${i}.remove`) !== "on"),
    ...parseJson<PlaceSuggestion[]>(form.get("areas.new"), []).filter((p) => p.placeId && p.placeName),
  ].filter((p, i, all) => all.findIndex((q) => q.placeId === p.placeId) === i).slice(0, 20);
  const serviceArea: ServiceArea | null = places.length || !address
    ? { businessType: address ? "CUSTOMER_AND_BUSINESS_LOCATION" : "CUSTOMER_LOCATION_ONLY", places }
    : null;
  if (!address && !places.length) back("error=area");

  // Hours
  const regularHours = readWeek(form, "");
  const moreHours: MoreHours[] = String(form.get("more.types") ?? "").split(",").filter(Boolean)
    .filter((typeId) => form.get(`more.${typeId}.on`) === "on")
    .map((typeId) => ({ typeId, periods: readWeek(form, `more.${typeId}.`) }))
    .filter((m) => m.periods.length);
  const existingSpecial = (loc.specialHours as unknown as SpecialHours[] | null) ?? [];
  const specialHours: SpecialHours[] = existingSpecial.filter((_, i) => form.get(`special.${i}.remove`) !== "on");
  const newDate = String(form.get("special.new.date") ?? "");
  if (DATE.test(newDate)) {
    const closed = form.get("special.new.closed") === "on";
    const open = String(form.get("special.new.open") ?? "");
    const close = String(form.get("special.new.close") ?? "");
    specialHours.push(closed || !TIME.test(open) || !TIME.test(close) ? { date: newDate, closed: true } : { date: newDate, closed: false, open, close });
  }
  specialHours.sort((a, b) => a.date.localeCompare(b.date));

  // Action links (Book, Order, Reserve...)
  const links: ActionLink[] = ACTION_LINK_TYPES.map((type) => ({ type, uri: str(form, `link.${type}`, 2000) })).filter((l) => l.uri);
  if ([websiteUrl, ...links.map((l) => l.uri)].some((u) => u && !URL_RE.test(u))) back("error=url");

  const patch: LocationPatch = {};
  if (title !== loc.title) patch.title = title;
  if (storeCode !== (loc.storeCode ?? "")) patch.storeCode = storeCode;
  if (!same(labels, loc.labels)) patch.labels = labels;
  if (primary && (primary.id !== loc.primaryCategoryId || !same(additional.map((c) => c.id), loc.additionalCategoryIds))) patch.categories = { primary, additional };
  if (description !== (loc.description ?? "")) patch.description = description;
  if (openingDate !== (loc.openingDate ?? "").slice(0, 7)) patch.openingDate = openingDate || null;
  if (phone !== (loc.phone ?? "")) patch.phone = phone;
  if (!same(additionalPhones, loc.additionalPhones)) { patch.additionalPhones = additionalPhones; patch.phone = phone; }
  if (websiteUrl !== (loc.websiteUrl ?? "")) patch.websiteUrl = websiteUrl;
  if (openStatus !== (loc.openStatus ?? "OPEN")) patch.openStatus = openStatus;
  if (!same(address, loc.postalAddress)) patch.address = address;
  if (!same(serviceArea, oldArea)) patch.serviceArea = serviceArea;
  if (!sameHours(regularHours, loc.regularHours as unknown as HoursPeriod[] | null)) patch.regularHours = regularHours;
  const oldMore = (loc.moreHours as unknown as MoreHours[] | null) ?? [];
  if (moreHours.length !== oldMore.length || moreHours.some((m) => !sameHours(m.periods, oldMore.find((o) => o.typeId === m.typeId)?.periods))) patch.moreHours = moreHours;
  if (!same(specialHours, existingSpecial)) patch.specialHours = specialHours;
  const linksChanged = !same(links, loc.actionLinks ?? []);

  try {
    if (loc.googleLocationName) {
      await client.updateLocation(loc.googleLocationName, patch, loc.languageCode);
      if (linksChanged) await api.saveActionLinks(loc.googleLocationName, links);
    }
  } catch (err) {
    console.error("[profile] Google update failed", err);
    back("error=google");
  }

  await db.location.update({
    where: { id: locationId },
    data: {
      title, storeCode: storeCode || null, labels, description: description || null, openingDate: patch.openingDate !== undefined ? openingDate || null : loc.openingDate,
      ...(patch.categories ? { primaryCategory: primary!.name, primaryCategoryId: primary!.id, additionalCategories: additional.map((c) => c.name), additionalCategoryIds: additional.map((c) => c.id) } : {}),
      phone: phone || null, additionalPhones, websiteUrl: websiteUrl || null, openStatus,
      postalAddress: address ? json(address) : Prisma.DbNull, serviceArea: serviceArea ? json(serviceArea) : Prisma.DbNull,
      ...(address ? { address: address.addressLines.join(", "), city: address.locality ?? null, country: address.regionCode } : { address: null }),
      regularHours: json(regularHours), moreHours: json(moreHours), specialHours: json(specialHours),
      hasHours: regularHours.length > 0, hasSpecialHours: specialHours.length > 0,
      actionLinks: json(links), bookingUrl: links.find((l) => l.type === "APPOINTMENT")?.uri ?? null,
    },
  });
  await audit({ workspaceId: ctx.workspace.id, actorId: ctx.user.id, action: "location.update", entity: "Location", entityId: locationId, after: { fields: Object.keys(patch), actionLinks: linksChanged ? (links as unknown as Prisma.InputJsonValue) : undefined } });
  revalidatePath(`/app/locations/${locationId}`);
  back("saved=1");
}

export async function searchCategoriesAction(locationId: string, query: string): Promise<Category[]> {
  const { ctx, loc, api } = await load(locationId);
  if (query.trim().length < 2) return [];
  return api.searchCategories(query.trim().slice(0, 60), loc.country ?? "US", ctx.user.locale || "en");
}

export async function searchPlacesAction(locationId: string, query: string): Promise<PlaceSuggestion[]> {
  const { ctx, loc } = await load(locationId);
  return searchPlaces(query.slice(0, 80), { demo: ctx.workspace.demoMode, languageCode: ctx.user.locale || "en", regionCode: loc.country ?? undefined });
}

/** Accept Google's suggested value for one field, or keep ours (which re-sends it so Google stops overriding). */
export async function resolveSuggestionAction(locationId: string, eventId: string, field: string, choice: "google" | "ours") {
  const { ctx, loc, client } = await load(locationId);
  const ev = await db.guardianEvent.findFirstOrThrow({ where: { id: eventId, locationId, kind: "GOOGLE_UPDATE" } });
  const fields = ((ev.details as unknown as { fields?: GoogleSuggestion[] } | null)?.fields ?? []);
  const s = fields.find((f) => f.field === field);
  if (!s) redirect(`/app/locations/${locationId}`);
  const hours = (loc.regularHours as unknown as HoursPeriod[] | null) ?? [];
  const patch: LocationPatch = {};
  const local: Prisma.LocationUpdateInput = {};
  const value = choice === "google" ? s.google : s.ours;
  if (field === "title") { patch.title = value; local.title = value; }
  else if (field === "phone") { patch.phone = value; local.phone = value || null; }
  else if (field === "websiteUrl") { patch.websiteUrl = value; local.websiteUrl = value || null; }
  else if (field === "description") { patch.description = value; local.description = value || null; }
  else if (field === "regularHours") {
    const h = choice === "google" ? (s.googleHours ?? hours) : hours;
    patch.regularHours = h; local.regularHours = json(h); local.hasHours = h.length > 0;
  }
  // Address and category suggestions are applied in Google's own editor or re-entered on the form.
  try {
    if (loc.googleLocationName && Object.keys(patch).length) await client.updateLocation(loc.googleLocationName, patch, loc.languageCode);
  } catch (err) {
    console.error("[profile] Google update failed", err);
    redirect(`/app/locations/${locationId}?error=google`);
  }
  const remaining = fields.filter((f) => f.field !== field);
  await db.location.update({ where: { id: locationId }, data: local });
  await db.guardianEvent.update({ where: { id: ev.id }, data: { details: json({ fields: remaining }), ...(remaining.length ? {} : { resolvedAt: new Date() }) } });
  await audit({ workspaceId: ctx.workspace.id, actorId: ctx.user.id, action: choice === "google" ? "location.acceptGoogleEdit" : "location.rejectGoogleEdit", entity: "Location", entityId: locationId, after: { field, value } });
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
