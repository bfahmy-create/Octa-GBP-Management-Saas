"use server";
// The rest of the Google profile: attributes and social links, services, food menus,
// photos, verification, instant alerts and adding a new branch to Google.

import { Prisma } from "@prisma/client";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { db } from "@/lib/db";
import { audit } from "@/lib/audit";
import { requirePermission } from "@/lib/auth/session";
import { profileApiFor } from "@/lib/google/profile-api";
import { MEDIA_CATEGORIES, DIETARY, type AttributeValue, type Category, type FoodMenu, type ServiceItem, type VerificationOption, type PostalAddress } from "@/lib/google/types";
import { loadEditableLocation as load } from "@/lib/services/profile-ctx";
import { attributeIsSet, syncMedia } from "@/lib/services/profile-sync";

const json = (v: unknown) => v as Prisma.InputJsonValue;
const URL_RE = /^https?:\/\//i;
const go = (locationId: string, tab: string, q: string): never => redirect(`/app/locations/${locationId}${tab ? `/${tab}` : ""}?${q}`);

function parseJson<T>(raw: FormDataEntryValue | null, fallback: T): T {
  try {
    return raw ? (JSON.parse(String(raw)) as T) : fallback;
  } catch {
    return fallback;
  }
}

// --- attributes (amenities, accessibility, payments, social profiles...) ------------------

export async function saveAttributesAction(locationId: string, form: FormData) {
  const { ctx, loc, api } = await load(locationId);
  if (!loc.googleLocationName) go(locationId, "attributes", "error=google");
  const meta = await api.attributeMeta(loc.googleLocationName!, ctx.user.locale || "en");
  const current = (loc.attributes as unknown as AttributeValue[] | null) ?? [];
  const next: AttributeValue[] = [];
  const changed: string[] = [];
  for (const m of meta) {
    const key = `attr.${m.id}`;
    let v: AttributeValue | null = null;
    if (m.type === "BOOL") {
      const raw = String(form.get(key) ?? "");
      if (raw === "yes" || raw === "no") v = { id: m.id, type: "BOOL", bool: raw === "yes" };
    } else if (m.type === "ENUM") {
      const raw = String(form.get(key) ?? "");
      if (m.options.some((o) => o.value === raw)) v = { id: m.id, type: "ENUM", enumValue: raw };
    } else if (m.type === "REPEATED_ENUM") {
      const set = form.getAll(key).map(String).filter((x) => m.options.some((o) => o.value === x));
      if (set.length) v = { id: m.id, type: "REPEATED_ENUM", set };
    } else {
      const uri = String(form.get(key) ?? "").trim().slice(0, 2000);
      if (uri && !URL_RE.test(uri)) go(locationId, "attributes", "error=url");
      if (uri) v = { id: m.id, type: "URL", uris: [uri] };
    }
    const before = current.find((c) => c.id === m.id);
    const beforeSet = before && attributeIsSet(before) ? before : null;
    if (JSON.stringify(beforeSet) !== JSON.stringify(v)) changed.push(m.id);
    if (v) next.push(v);
  }
  // Keep values for attributes Google no longer lists for this category untouched.
  const kept = current.filter((c) => !meta.some((m) => m.id === c.id));
  try {
    await api.updateAttributes(loc.googleLocationName!, next, changed);
  } catch (err) {
    console.error("[attributes] Google update failed", err);
    go(locationId, "attributes", "error=google");
  }
  const all = [...kept, ...next];
  await db.location.update({ where: { id: locationId }, data: { attributes: json(all), attributesCount: all.filter(attributeIsSet).length } });
  await audit({ workspaceId: ctx.workspace.id, actorId: ctx.user.id, action: "location.attributes", entity: "Location", entityId: locationId, after: { changed } });
  revalidatePath(`/app/locations/${locationId}/attributes`);
  go(locationId, "attributes", "saved=1");
}

// --- services and food menus ------------------------------------------------------------

function cleanPrice(p: unknown, currency: string) {
  const amount = Number((p as { amount?: unknown } | undefined)?.amount);
  return Number.isFinite(amount) && amount > 0 ? { currency, amount: Math.round(amount * 100) / 100 } : undefined;
}

export async function saveServicesAction(locationId: string, form: FormData) {
  const { ctx, loc, client } = await load(locationId);
  const currency = String(form.get("currency") ?? "USD").slice(0, 3).toUpperCase();
  const cats = [loc.primaryCategoryId, ...loc.additionalCategoryIds].filter(Boolean) as string[];
  const items = parseJson<ServiceItem[]>(form.get("services"), [])
    .map((i): ServiceItem => ({
      ...(i.serviceTypeId ? { serviceTypeId: String(i.serviceTypeId).slice(0, 200) } : { categoryId: cats.includes(String(i.categoryId)) ? String(i.categoryId) : cats[0] }),
      name: String(i.name ?? "").trim().slice(0, 140),
      description: String(i.description ?? "").trim().slice(0, 300) || undefined,
      price: cleanPrice(i.price, currency),
    }))
    .filter((i) => i.serviceTypeId || (i.name && i.categoryId))
    .slice(0, 100);
  try {
    if (loc.googleLocationName) await client.updateLocation(loc.googleLocationName, { serviceItems: items }, loc.languageCode);
  } catch (err) {
    console.error("[services] Google update failed", err);
    go(locationId, "services", "error=google");
  }
  await db.location.update({ where: { id: locationId }, data: { serviceItems: json(items), servicesCount: items.length } });
  await audit({ workspaceId: ctx.workspace.id, actorId: ctx.user.id, action: "location.services", entity: "Location", entityId: locationId, after: { count: items.length } });
  revalidatePath(`/app/locations/${locationId}/services`);
  go(locationId, "services", "saved=1");
}

export async function saveMenuAction(locationId: string, form: FormData) {
  const { ctx, loc, api } = await load(locationId);
  if (!loc.canHaveFoodMenus) go(locationId, "services", "error=google");
  const currency = String(form.get("currency") ?? "USD").slice(0, 3).toUpperCase();
  const t = (v: unknown, max: number) => String(v ?? "").trim().slice(0, max);
  const menus: FoodMenu[] = parseJson<FoodMenu[]>(form.get("menus"), [])
    .map((m) => ({
      name: t(m.name, 140) || "Menu",
      description: t(m.description, 1000) || undefined,
      sourceUrl: URL_RE.test(t(m.sourceUrl, 2000)) ? t(m.sourceUrl, 2000) : undefined,
      cuisines: [],
      sections: (m.sections ?? []).map((s) => ({
        name: t(s.name, 140),
        description: t(s.description, 1000) || undefined,
        items: (s.items ?? []).map((i) => ({
          name: t(i.name, 140),
          description: t(i.description, 1000) || undefined,
          price: cleanPrice(i.price, currency),
          dietary: (i.dietary ?? []).filter((d) => (DIETARY as readonly string[]).includes(d)),
          spiciness: ["MILD", "MEDIUM", "HOT"].includes(String(i.spiciness)) ? String(i.spiciness) : undefined,
        })).filter((i) => i.name),
      })).filter((s) => s.name && s.items.length),
    }))
    .filter((m) => m.sections.length)
    .slice(0, 10);
  try {
    if (loc.googleLocationName && loc.googleAccountName) await api.updateFoodMenus(loc.googleAccountName, loc.googleLocationName, menus, loc.languageCode);
  } catch (err) {
    console.error("[menu] Google update failed", err);
    go(locationId, "services", "error=google");
  }
  await db.location.update({ where: { id: locationId }, data: { foodMenu: json(menus) } });
  await audit({ workspaceId: ctx.workspace.id, actorId: ctx.user.id, action: "location.menu", entity: "Location", entityId: locationId, after: { menus: menus.length, items: menus.reduce((n, m) => n + m.sections.reduce((k, s) => k + s.items.length, 0), 0) } });
  revalidatePath(`/app/locations/${locationId}/services`);
  go(locationId, "services", "saved=1");
}

// --- photos ------------------------------------------------------------------------------

const MAX_BYTES = 5 * 1024 * 1024; // Google's limit for one photo is 5 MB (the uploader resizes before sending)
const category = (v: FormDataEntryValue | null) => ((MEDIA_CATEGORIES as readonly string[]).includes(String(v)) ? String(v) : "ADDITIONAL");

export async function uploadPhotosAction(locationId: string, form: FormData) {
  const { ctx, loc, api } = await load(locationId, "posts.publish");
  if (!loc.googleLocationName || !loc.googleAccountName) go(locationId, "photos", "error=google");
  const cat = category(form.get("category"));
  const description = String(form.get("description") ?? "").trim().slice(0, 300) || undefined;
  const files = form.getAll("files").filter((f): f is File => typeof f === "object" && "arrayBuffer" in f && f.size > 0).slice(0, 10);
  const urls = String(form.get("urls") ?? "").split(/\s+/).map((u) => u.trim()).filter((u) => URL_RE.test(u)).slice(0, 10);
  if (!files.length && !urls.length) go(locationId, "photos", "error=nofile");
  if (files.some((f) => f.size > MAX_BYTES || !/^image\/(jpeg|png)$|^video\//.test(f.type))) go(locationId, "photos", "error=file");
  const created = [];
  try {
    for (const f of files) created.push(await api.uploadMedia(loc.googleAccountName!, loc.googleLocationName!, { bytes: new Uint8Array(await f.arrayBuffer()), contentType: f.type }, cat, description));
    for (const url of urls) created.push(await api.uploadMedia(loc.googleAccountName!, loc.googleLocationName!, { url }, cat, description));
  } catch (err) {
    console.error("[photos] upload failed", err);
    go(locationId, "photos", "error=google");
  }
  for (const m of created) {
    await db.locationMedia.create({ data: { locationId, googleName: m.name, source: "OWNER", format: m.format, category: m.category ?? cat, url: m.url, thumbnailUrl: m.thumbnailUrl ?? null, description: m.description ?? null, takenAt: new Date() } });
  }
  await db.location.update({ where: { id: locationId }, data: { photoCount: await db.locationMedia.count({ where: { locationId, source: "OWNER" } }), lastPhotoAt: new Date() } });
  await audit({ workspaceId: ctx.workspace.id, actorId: ctx.user.id, action: "location.photos.upload", entity: "Location", entityId: locationId, after: { count: created.length, category: cat } });
  revalidatePath(`/app/locations/${locationId}/photos`);
  go(locationId, "photos", `saved=${created.length}`);
}

async function ownMedia(locationId: string, mediaId: string) {
  const ctxLoc = await load(locationId, "posts.publish");
  const media = await db.locationMedia.findFirstOrThrow({ where: { id: mediaId, locationId, source: "OWNER" } });
  return { ...ctxLoc, media };
}

export async function setPhotoCategoryAction(locationId: string, mediaId: string, form: FormData) {
  const { ctx, api, media } = await ownMedia(locationId, mediaId);
  const cat = category(form.get("category"));
  try {
    await api.setMediaCategory(media.googleName, cat);
  } catch (err) {
    console.error("[photos] category change failed", err);
    go(locationId, "photos", "error=google");
  }
  await db.locationMedia.update({ where: { id: media.id }, data: { category: cat } });
  await audit({ workspaceId: ctx.workspace.id, actorId: ctx.user.id, action: "location.photos.category", entity: "LocationMedia", entityId: media.id, after: { category: cat } });
  revalidatePath(`/app/locations/${locationId}/photos`);
  go(locationId, "photos", "updated=1");
}

export async function deletePhotoAction(locationId: string, mediaId: string) {
  const { ctx, api, media } = await ownMedia(locationId, mediaId);
  try {
    await api.deleteMedia(media.googleName);
  } catch (err) {
    console.error("[photos] delete failed", err);
    go(locationId, "photos", "error=google");
  }
  await db.locationMedia.delete({ where: { id: media.id } });
  await db.location.update({ where: { id: locationId }, data: { photoCount: await db.locationMedia.count({ where: { locationId, source: "OWNER" } }) } });
  await audit({ workspaceId: ctx.workspace.id, actorId: ctx.user.id, action: "location.photos.delete", entity: "LocationMedia", entityId: media.id, before: { url: media.url, category: media.category } });
  revalidatePath(`/app/locations/${locationId}/photos`);
  go(locationId, "photos", "deleted=1");
}

export async function refreshPhotosAction(locationId: string) {
  const { loc, api } = await load(locationId, "posts.publish");
  if (loc.googleLocationName && loc.googleAccountName) {
    try {
      await syncMedia(locationId, await api.listMedia(loc.googleAccountName, loc.googleLocationName));
    } catch (err) {
      console.error("[photos] refresh failed", err);
      go(locationId, "photos", "error=google");
    }
  }
  revalidatePath(`/app/locations/${locationId}/photos`);
  go(locationId, "photos", "");
}

// --- verification ------------------------------------------------------------------------

interface VomJson {
  hasVoiceOfMerchant?: boolean;
  pending?: { name: string; method: string; createTime: string };
}

export async function startVerificationAction(locationId: string, form: FormData) {
  const { ctx, loc, api } = await load(locationId);
  if (!loc.googleLocationName) go(locationId, "verification", "error=google");
  const option: VerificationOption = { method: String(form.get("method")) as VerificationOption["method"], detail: String(form.get("detail") ?? "") || undefined };
  let pending;
  try {
    const v = await api.startVerification(loc.googleLocationName!, option, ctx.user.locale || "en");
    pending = { name: v.name, method: v.method, createTime: v.createTime };
  } catch (err) {
    console.error("[verify] start failed", err);
    go(locationId, "verification", "error=google");
  }
  const vom = { ...((loc.voiceOfMerchant as VomJson | null) ?? {}), pending };
  await db.location.update({ where: { id: locationId }, data: { voiceOfMerchant: json(vom) } });
  await audit({ workspaceId: ctx.workspace.id, actorId: ctx.user.id, action: "location.verify.start", entity: "Location", entityId: locationId, after: { method: option.method } });
  go(locationId, "verification", "started=1");
}

export async function completeVerificationAction(locationId: string, form: FormData) {
  const { ctx, loc, api } = await load(locationId);
  const vom = (loc.voiceOfMerchant as VomJson | null) ?? {};
  const pin = String(form.get("pin") ?? "").replace(/\D/g, "").slice(0, 8);
  if (!vom.pending || !loc.googleLocationName) go(locationId, "verification", "error=google");
  try {
    await api.completeVerification(vom.pending!.name, pin);
  } catch (err) {
    console.error("[verify] complete failed", err);
    go(locationId, "verification", "error=pin");
  }
  let fresh: object = { hasVoiceOfMerchant: true, hasBusinessAuthority: true };
  try {
    if (!ctx.workspace.demoMode) fresh = await api.voiceOfMerchant(loc.googleLocationName!);
  } catch { /* keep optimistic state; next sync refreshes it */ }
  await db.location.update({ where: { id: locationId }, data: { voiceOfMerchant: json(fresh), verified: true } });
  await db.guardianEvent.updateMany({ where: { locationId, kind: "UNVERIFIED", resolvedAt: null }, data: { resolvedAt: new Date() } });
  await audit({ workspaceId: ctx.workspace.id, actorId: ctx.user.id, action: "location.verify.complete", entity: "Location", entityId: locationId });
  go(locationId, "verification", "verified=1");
}

export async function refreshVerificationAction(locationId: string) {
  const { loc, api } = await load(locationId);
  if (loc.googleLocationName) {
    try {
      const vom = await api.voiceOfMerchant(loc.googleLocationName);
      const pending = (loc.voiceOfMerchant as VomJson | null)?.pending;
      await db.location.update({ where: { id: locationId }, data: { voiceOfMerchant: json({ ...vom, ...(vom.hasVoiceOfMerchant ? {} : { pending }) }), verified: vom.hasVoiceOfMerchant } });
    } catch (err) {
      console.error("[verify] refresh failed", err);
      go(locationId, "verification", "error=google");
    }
  }
  revalidatePath(`/app/locations/${locationId}/verification`);
  go(locationId, "verification", "");
}

// --- instant alerts (Google Notifications API -> Pub/Sub -> /api/google/pubsub) ----------

export async function setGoogleAlertsAction(enable: boolean) {
  const ctx = await requirePermission("google.connect");
  const topic = process.env.GOOGLE_PUBSUB_TOPIC ?? null;
  if (enable && !ctx.workspace.demoMode && (!topic || !process.env.GOOGLE_PUBSUB_PUSH_TOKEN)) redirect("/app/notifications?alerts=not_configured");
  if (!ctx.workspace.demoMode) {
    const connections = await db.googleConnection.findMany({ where: { workspaceId: ctx.workspace.id, status: "active" } });
    try {
      for (const c of connections) {
        const api = profileApiFor({ demoMode: false, encryptedRefreshToken: c.encryptedRefreshToken });
        const accounts = await db.location.findMany({ where: { connectionId: c.id, googleAccountName: { not: null } }, distinct: ["googleAccountName"], select: { googleAccountName: true } });
        for (const a of accounts) await api.setNotifications(a.googleAccountName!, enable ? topic : null);
      }
    } catch (err) {
      console.error("[alerts] Google notification setting failed", err);
      redirect("/app/notifications?alerts=error");
    }
  }
  await db.workspace.update({ where: { id: ctx.workspace.id }, data: { googleAlerts: enable } });
  await audit({ workspaceId: ctx.workspace.id, actorId: ctx.user.id, action: enable ? "google.alerts.on" : "google.alerts.off", entity: "Workspace", entityId: ctx.workspace.id });
  revalidatePath("/app/notifications");
  redirect(`/app/notifications?alerts=${enable ? "on" : "off"}`);
}

// --- add a new branch to Google ------------------------------------------------------------

export async function createLocationAction(form: FormData) {
  const ctx = await requirePermission("locations.edit");
  if (!ctx.scope.allLocations) redirect("/app/locations/new?error=scope");
  const s = (k: string, max = 200) => String(form.get(k) ?? "").trim().slice(0, max);
  const title = s("title", 120);
  const cats = parseJson<{ primary?: Category; additional?: Category[] }>(form.get("categories"), {});
  const cat = cats.primary;
  const additional = (cats.additional ?? []).filter((c) => c.id?.startsWith("categories/") && c.id !== cat?.id).slice(0, 9);
  const regionCode = s("addr.country", 2).toUpperCase();
  const addressLines = [s("addr.line1"), s("addr.line2")].filter(Boolean);
  const address: PostalAddress | undefined = regionCode && addressLines.length ? { regionCode, addressLines, locality: s("addr.city", 100) || undefined, administrativeArea: s("addr.area", 100) || undefined, postalCode: s("addr.postal", 20) || undefined } : undefined;
  const websiteUrl = s("websiteUrl", 2000);
  if (!title || !cat?.id?.startsWith("categories/") || !address) redirect("/app/locations/new?error=missing");
  if (websiteUrl && !URL_RE.test(websiteUrl)) redirect("/app/locations/new?error=url");

  const connectionId = s("connectionId", 60);
  const connection = connectionId ? await db.googleConnection.findFirst({ where: { id: connectionId, workspaceId: ctx.workspace.id, status: "active" } }) : null;
  if (!ctx.workspace.demoMode && !connection) redirect("/app/locations/new?error=connection");
  const account = ctx.workspace.demoMode
    ? "accounts/demo"
    : (await db.location.findFirst({ where: { connectionId: connection!.id, googleAccountName: { not: null } }, select: { googleAccountName: true } }))?.googleAccountName;
  if (!account) redirect("/app/locations/new?error=connection");
  const api = profileApiFor({ demoMode: ctx.workspace.demoMode, encryptedRefreshToken: connection?.encryptedRefreshToken });
  const languageCode = ctx.user.locale || "en";
  let name: string;
  try {
    name = await api.createLocation(account!, { title, primaryCategory: cat!, additionalCategories: additional, address, phone: s("phone", 40) || undefined, websiteUrl: websiteUrl || undefined, languageCode });
  } catch (err) {
    console.error("[locations] create failed", err);
    redirect("/app/locations/new?error=google");
  }
  const loc = await db.location.create({
    data: {
      workspaceId: ctx.workspace.id, connectionId: connection?.id ?? null, googleAccountName: account, googleLocationName: name!,
      title, primaryCategory: cat!.name, primaryCategoryId: cat!.id, additionalCategories: additional.map((c) => c.name), additionalCategoryIds: additional.map((c) => c.id), postalAddress: json(address), address: address!.addressLines.join(", "),
      city: address!.locality ?? null, country: regionCode, phone: s("phone", 40) || null, websiteUrl: websiteUrl || null,
      languageCode, timeZone: ctx.workspace.timeZone, verified: false, voiceOfMerchant: json({ hasVoiceOfMerchant: false, hasBusinessAuthority: false, next: "VERIFY" }),
      profileSyncedAt: new Date(),
    },
  });
  await audit({ workspaceId: ctx.workspace.id, actorId: ctx.user.id, action: "location.create", entity: "Location", entityId: loc.id, after: { title, category: cat!.name, googleLocationName: name! } });
  redirect(`/app/locations/${loc.id}/verification?created=1`);
}

export async function searchNewCategoriesAction(regionCode: string, query: string): Promise<Category[]> {
  const ctx = await requirePermission("locations.edit");
  if (query.trim().length < 2) return [];
  const connection = ctx.workspace.demoMode ? null : await db.googleConnection.findFirst({ where: { workspaceId: ctx.workspace.id, status: "active" } });
  const api = profileApiFor({ demoMode: ctx.workspace.demoMode, encryptedRefreshToken: connection?.encryptedRefreshToken });
  return api.searchCategories(query.trim().slice(0, 60), regionCode || "US", ctx.user.locale || "en");
}
