"use server";
// Server actions for the dashboard. Every action checks the member's permission and location scope.

import { randomBytes } from "node:crypto";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { db } from "@/lib/db";
import { requireCtx, requirePermission } from "@/lib/auth/session";
import { canAccessLocation, canAssignRole, type Role } from "@/lib/rbac";
import { audit } from "@/lib/audit";
import { syncWorkspace, sendReply } from "@/lib/services/sync";
import { createBulkPost } from "@/lib/services/publish";
import { getAi } from "@/lib/ai/provider";
import { pickTemplate } from "@/lib/ai/autoreply";
import { fillTemplate } from "@/lib/ai/categories";
import { getPaymentProvider } from "@/lib/billing/payments";
import { availablePlans, type Interval, type PlanCode } from "@/lib/billing/plans";
import { getCatalog } from "@/lib/billing/catalog";

// --- Locations & sync -----------------------------------------------------------------

export async function syncNow() {
  const ctx = await requirePermission("locations.edit");
  const r = await syncWorkspace(ctx.workspace.id);
  revalidatePath("/app", "layout");
  return r;
}

export async function setLocationManaged(locationId: string, managed: boolean) {
  const ctx = await requirePermission("locations.edit");
  if (!canAccessLocation(ctx.scope, locationId)) throw new Error("Forbidden");
  await db.location.update({ where: { id: locationId, workspaceId: ctx.workspace.id }, data: { managed } });
  await syncQuantity(ctx.workspace.id);
  revalidatePath("/app/locations");
}

export async function setLocationGroup(locationId: string, groupId: string | null) {
  const ctx = await requirePermission("locations.edit");
  await db.location.update({ where: { id: locationId, workspaceId: ctx.workspace.id }, data: { groupId } });
  revalidatePath("/app/locations");
}

export async function addGroup(form: FormData) {
  const ctx = await requirePermission("locations.edit");
  const name = String(form.get("name") ?? "").trim();
  if (name) await db.locationGroup.create({ data: { workspaceId: ctx.workspace.id, name } });
  revalidatePath("/app/locations");
}

export async function resolveGuardian(eventId: string) {
  const ctx = await requirePermission("locations.edit");
  const ev = await db.guardianEvent.findUniqueOrThrow({ where: { id: eventId }, include: { location: true } });
  if (ev.location.workspaceId !== ctx.workspace.id) throw new Error("Forbidden");
  await db.guardianEvent.update({ where: { id: eventId }, data: { resolvedAt: new Date() } });
  await audit({ workspaceId: ctx.workspace.id, actorId: ctx.user.id, action: "guardian.resolve", entity: "GuardianEvent", entityId: eventId });
  revalidatePath("/app/locations");
}

async function syncQuantity(workspaceId: string) {
  const count = await db.location.count({ where: { workspaceId, managed: true } });
  const sub = await db.subscription.update({ where: { workspaceId }, data: { locationQuantity: count } });
  if (sub.status === "ACTIVE" && sub.providerSubscriptionId) {
    await getPaymentProvider().updateQuantity(sub.providerSubscriptionId, count);
  }
}

// --- Inbox ------------------------------------------------------------------------------

async function loadConversation(conversationId: string) {
  const ctx = await requirePermission("reviews.reply");
  const conv = await db.conversation.findUniqueOrThrow({ where: { id: conversationId }, include: { location: true } });
  if (conv.workspaceId !== ctx.workspace.id || !canAccessLocation(ctx.scope, conv.locationId)) throw new Error("Forbidden");
  return { ctx, conv };
}

export async function replyAction(conversationId: string, body: string) {
  const { ctx } = await loadConversation(conversationId);
  if (!body.trim()) return;
  await sendReply(conversationId, body.trim(), { actorType: "user", userId: ctx.user.id });
  revalidatePath("/app/inbox");
}

export async function draftAiReply(conversationId: string): Promise<string> {
  const { conv } = await loadConversation(conversationId);
  const keywords = await db.keyword.findMany({ where: { locationId: conv.locationId }, orderBy: { priority: "desc" }, take: 5 });
  return getAi().draftReply(
    { body: conv.body, rating: conv.rating, authorName: conv.authorName, businessName: conv.location.title, businessCategory: conv.location.primaryCategory },
    { tone: "warm", keywords: keywords.map((k) => k.term), language: conv.language ?? undefined },
  );
}

export async function presetReply(conversationId: string): Promise<string> {
  const { ctx, conv } = await loadConversation(conversationId);
  const templates = await db.replyTemplate.findMany({ where: { workspaceId: ctx.workspace.id } });
  const t = pickTemplate(templates, conv.category ?? "other", conv.language ?? "en", ctx.workspace.defaultLocale);
  return t ? fillTemplate(t.body, { name: conv.authorName, business: conv.location.title }) : "";
}

// --- Auto-reply -------------------------------------------------------------------------

/** Google's API policy requires the owner's prior, specific consent before replies are posted automatically. */
export async function setAutoSendConsent(form: FormData) {
  const ctx = await requirePermission("autoreply.manage");
  const consent = form.get("consent") === "on";
  await db.workspace.update({ where: { id: ctx.workspace.id }, data: { autoSendConsentAt: consent ? new Date() : null } });
  if (!consent) await db.autoReplyRule.updateMany({ where: { workspaceId: ctx.workspace.id }, data: { requireApproval: true } });
  await audit({ workspaceId: ctx.workspace.id, actorId: ctx.user.id, action: consent ? "autoreply.consent.given" : "autoreply.consent.withdrawn", entity: "Workspace", entityId: ctx.workspace.id });
  revalidatePath("/app/auto-reply");
}

export async function saveRule(form: FormData) {
  const ctx = await requirePermission("autoreply.manage");
  const consented = Boolean((await db.workspace.findUniqueOrThrow({ where: { id: ctx.workspace.id }, select: { autoSendConsentAt: true } })).autoSendConsentAt);
  const id = String(form.get("id") ?? "");
  const data = {
    mode: String(form.get("mode")) as "OFF" | "AI_WRITE" | "AI_CLASSIFY_PRESET",
    minRating: Number(form.get("minRating") ?? 1),
    maxRating: Number(form.get("maxRating") ?? 5),
    requireApproval: form.get("requireApproval") === "on" || !consented,
    delayMinutes: Math.max(0, Number(form.get("delayMinutes") ?? 0)),
    enabled: form.get("enabled") === "on",
    categories: form.getAll("categories").map(String),
  };
  if (id) await db.autoReplyRule.update({ where: { id, workspaceId: ctx.workspace.id }, data });
  else await db.autoReplyRule.create({ data: { ...data, workspaceId: ctx.workspace.id } });
  await audit({ workspaceId: ctx.workspace.id, actorId: ctx.user.id, action: id ? "autoreply.update" : "autoreply.create", entity: "AutoReplyRule", entityId: id || undefined, after: data });
  revalidatePath("/app/auto-reply");
}

export async function deleteRule(id: string) {
  const ctx = await requirePermission("autoreply.manage");
  await db.autoReplyRule.delete({ where: { id, workspaceId: ctx.workspace.id } });
  revalidatePath("/app/auto-reply");
}

export async function saveTemplate(form: FormData) {
  const ctx = await requirePermission("autoreply.manage");
  const category = String(form.get("category"));
  const language = String(form.get("language") || "en");
  const body = String(form.get("body") ?? "");
  await db.replyTemplate.upsert({
    where: { workspaceId_category_language: { workspaceId: ctx.workspace.id, category, language } },
    create: { workspaceId: ctx.workspace.id, category, language, body },
    update: { body },
  });
  revalidatePath("/app/auto-reply");
}

// --- Posts ------------------------------------------------------------------------------

export async function publishAction(form: FormData) {
  const ctx = await requirePermission("posts.publish");
  const locationIds = form.getAll("locationIds").map(String).filter((id) => canAccessLocation(ctx.scope, id));
  const mediaUrls = String(form.get("mediaUrls") ?? "").split(/\s+/).map((s) => s.trim()).filter((s) => /^https:\/\//.test(s));
  await createBulkPost({
    workspaceId: ctx.workspace.id,
    userId: ctx.user.id,
    type: String(form.get("type")) as "PHOTO" | "UPDATE" | "OFFER" | "EVENT",
    summary: String(form.get("summary") ?? "") || undefined,
    mediaUrls,
    photoCategory: String(form.get("photoCategory") ?? "") || undefined,
    ctaType: String(form.get("ctaType") ?? "") || undefined,
    ctaUrl: String(form.get("ctaUrl") ?? "") || undefined,
    trackCta: form.get("trackCta") === "on",
    locationIds,
    scheduleLocal: String(form.get("scheduleLocal") ?? "") || undefined,
  });
  revalidatePath("/app/posts");
}

// --- Keywords ---------------------------------------------------------------------------

export async function setKeywordMode(locationId: string, mode: "AI" | "MANUAL") {
  const ctx = await requirePermission("keywords.manage");
  if (!canAccessLocation(ctx.scope, locationId)) throw new Error("Forbidden");
  await db.location.update({ where: { id: locationId, workspaceId: ctx.workspace.id }, data: { keywordMode: mode } });
  revalidatePath("/app/keywords");
}

export async function suggestKeywords(locationId: string) {
  const ctx = await requirePermission("keywords.manage");
  const loc = await db.location.findFirstOrThrow({ where: { id: locationId, workspaceId: ctx.workspace.id } });
  const terms = await getAi().suggestKeywords({
    businessName: loc.title, category: loc.primaryCategory, city: loc.city, country: loc.country,
    description: loc.description, services: loc.additionalCategories, language: loc.languageCode,
  });
  for (const [i, term] of terms.entries()) {
    await db.keyword.upsert({
      where: { locationId_term: { locationId, term } },
      create: { locationId, term, source: "AI", language: loc.languageCode, priority: terms.length - i },
      update: {},
    });
  }
  revalidatePath("/app/keywords");
}

export async function addKeyword(form: FormData) {
  const ctx = await requirePermission("keywords.manage");
  const locationId = String(form.get("locationId"));
  const term = String(form.get("term") ?? "").trim();
  if (!term || !canAccessLocation(ctx.scope, locationId)) return;
  await db.location.findFirstOrThrow({ where: { id: locationId, workspaceId: ctx.workspace.id } });
  await db.keyword.upsert({ where: { locationId_term: { locationId, term } }, create: { locationId, term, source: "MANUAL" }, update: {} });
  revalidatePath("/app/keywords");
}

/** Adds a real Google search term (Performance API) as a target keyword. */
export async function addSearchTermKeyword(locationId: string, term: string) {
  const ctx = await requirePermission("keywords.manage");
  if (!canAccessLocation(ctx.scope, locationId)) throw new Error("Forbidden");
  const loc = await db.location.findFirstOrThrow({ where: { id: locationId, workspaceId: ctx.workspace.id } });
  await db.keyword.upsert({
    where: { locationId_term: { locationId, term } },
    create: { locationId, term, source: "GOOGLE_SEARCH", language: /[\u0600-\u06FF]/.test(term) ? "ar" : loc.languageCode, priority: 50 },
    update: {},
  });
  revalidatePath("/app/keywords");
}

export async function removeKeyword(id: string) {
  const ctx = await requirePermission("keywords.manage");
  const kw = await db.keyword.findUniqueOrThrow({ where: { id }, include: { location: true } });
  if (kw.location.workspaceId !== ctx.workspace.id) throw new Error("Forbidden");
  await db.keyword.delete({ where: { id } });
  revalidatePath("/app/keywords");
}

// --- Team -------------------------------------------------------------------------------

export async function inviteMember(form: FormData) {
  const ctx = await requirePermission("team.manage");
  const role = String(form.get("role")) as Role;
  if (!canAssignRole(ctx.role, role)) throw new Error("Forbidden");
  const locationIds = form.getAll("locationIds").map(String);
  await db.invite.create({
    data: {
      workspaceId: ctx.workspace.id,
      email: String(form.get("email")).trim().toLowerCase(),
      role,
      locationIds,
      token: randomBytes(24).toString("base64url"),
      expiresAt: new Date(Date.now() + 7 * 86_400_000),
    },
  });
  await audit({ workspaceId: ctx.workspace.id, actorId: ctx.user.id, action: "team.invite", entity: "Invite", after: { role, locations: locationIds.length } });
  revalidatePath("/app/team");
}

export async function updateMember(form: FormData) {
  const ctx = await requirePermission("team.manage");
  const membershipId = String(form.get("membershipId"));
  const role = String(form.get("role")) as Role;
  const target = await db.membership.findUniqueOrThrow({ where: { id: membershipId } });
  if (target.workspaceId !== ctx.workspace.id || !canAssignRole(ctx.role, role) || !canAssignRole(ctx.role, target.role as Role)) throw new Error("Forbidden");
  const locationIds = form.getAll("locationIds").map(String);
  const allLocations = form.get("allLocations") === "on";
  await db.$transaction([
    db.membership.update({ where: { id: membershipId }, data: { role, allLocations } }),
    db.membershipLocation.deleteMany({ where: { membershipId } }),
    ...(allLocations ? [] : [db.membershipLocation.createMany({ data: locationIds.map((locationId) => ({ membershipId, locationId })) })]),
  ]);
  await audit({ workspaceId: ctx.workspace.id, actorId: ctx.user.id, action: "team.update", entity: "Membership", entityId: membershipId, before: { role: target.role }, after: { role, allLocations, locations: locationIds.length } });
  revalidatePath("/app/team");
}

// --- Notifications ----------------------------------------------------------------------

export async function saveNotificationPrefs(form: FormData) {
  const ctx = await requireCtx();
  const events = form.getAll("event").map(String);
  const quietStart = String(form.get("quietStart") ?? "") || null;
  const quietEnd = String(form.get("quietEnd") ?? "") || null;
  for (const event of events) {
    const inApp = form.get(`inApp:${event}`) === "on" ? "INSTANT" : "OFF";
    const email = String(form.get(`email:${event}`) ?? "OFF") as "INSTANT" | "HOURLY" | "DAILY" | "OFF";
    for (const [channel, mode] of [["IN_APP", inApp], ["EMAIL", email]] as const) {
      await db.notificationPreference.upsert({
        where: { membershipId_event_channel: { membershipId: ctx.membershipId, event, channel } },
        create: { membershipId: ctx.membershipId, event, channel, mode, quietStart, quietEnd },
        update: { mode, quietStart, quietEnd },
      });
    }
  }
  revalidatePath("/app/notifications");
}

export async function markAllRead() {
  const ctx = await requireCtx();
  await db.notification.updateMany({ where: { userId: ctx.user.id, workspaceId: ctx.workspace.id, readAt: null }, data: { readAt: new Date() } });
  revalidatePath("/app", "layout");
}

// --- Billing ----------------------------------------------------------------------------

export async function checkoutAction(plan: PlanCode, interval: Interval, locations: number, currency: string) {
  const ctx = await requirePermission("billing.manage");
  const catalog = await getCatalog();
  if (!availablePlans(ctx.workspace.isAgency, catalog).includes(plan)) throw new Error("PLAN_NOT_AVAILABLE");
  const managed = await db.location.count({ where: { workspaceId: ctx.workspace.id, managed: true } });
  const qty = Math.max(locations, managed, catalog.plans[plan].minLocations);
  if (catalog.plans[plan].maxLocations !== null && qty > catalog.plans[plan].maxLocations!) throw new Error("OVER_PLAN_LIMIT");
  const base = process.env.APP_URL ?? "http://localhost:3000";
  const result = await getPaymentProvider().createCheckout({
    workspaceId: ctx.workspace.id,
    customerEmail: ctx.user.email,
    plan, interval, locations: qty, currency,
    successUrl: `${base}/app/billing?activated=1`,
    cancelUrl: `${base}/app/billing`,
  });
  await db.subscription.update({
    where: { workspaceId: ctx.workspace.id },
    data: {
      plan, interval, currency, locationQuantity: qty,
      provider: getPaymentProvider().id,
      providerCustomerId: result.providerCustomerId,
      providerSubscriptionId: result.providerSubscriptionId,
      ...(result.activated
        ? { status: "ACTIVE", currentPeriodEnd: new Date(Date.now() + (interval === "YEAR" ? 365 : 30) * 86_400_000) }
        : {}),
    },
  });
  await audit({ workspaceId: ctx.workspace.id, actorId: ctx.user.id, action: "billing.checkout", entity: "Subscription", after: { plan, interval, qty, currency } });
  if (result.redirectUrl) redirect(result.redirectUrl);
}
