// Pulls locations and reviews from Google (or demo data), runs AI classification and the
// auto-reply rules, raises Profile Guardian alerts and notifications. Run on connect and
// on a schedule by the worker (every 15-60 min depending on plan).

import { Prisma } from "@prisma/client";
import { db } from "@/lib/db";
import { gbpClientFor, type GbpClient, type GbpLocation } from "@/lib/google/client";
import { getAi } from "@/lib/ai/provider";
import { decide } from "@/lib/ai/autoreply";
import { audit } from "@/lib/audit";
import { notify } from "./notify";
import { syncInsights } from "./insights";
import { profileApiFor } from "@/lib/google/profile-api";
import { syncProfileExtras } from "./profile-sync";

export async function syncWorkspace(workspaceId: string) {
  const ws = await db.workspace.findUniqueOrThrow({ where: { id: workspaceId }, include: { googleConnections: true } });
  const sources = ws.demoMode
    ? [{ connectionId: null as string | null, client: gbpClientFor({ demoMode: true }), api: profileApiFor({ demoMode: true }) }]
    : ws.googleConnections
        .filter((c) => c.status === "active")
        .map((c) => ({
          connectionId: c.id as string | null,
          client: gbpClientFor({ demoMode: false, encryptedRefreshToken: c.encryptedRefreshToken }),
          api: profileApiFor({ demoMode: false, encryptedRefreshToken: c.encryptedRefreshToken }),
        }));

  let newReviews = 0;
  for (const { connectionId, client, api } of sources) {
    for (const account of await client.listAccounts()) {
      for (const gl of await client.listLocations(account.name)) {
        const location = await upsertLocation(workspaceId, connectionId, account.name, gl, ws.demoMode);
        if (!location.managed) continue;
        newReviews += await syncLocationReviews(location, client);
        await refreshLocationStats(location.id);
        try {
          await syncProfileExtras(location.id, api, { demo: ws.demoMode, hasGoogleUpdates: gl.hasGoogleUpdates });
        } catch (err) {
          console.error(`[sync] profile details failed for ${gl.name}`, err);
        }
        try {
          await syncInsights(location.id, client, gl.name);
        } catch (err) {
          console.error(`[sync] performance data failed for ${gl.name}`, err);
        }
      }
    }
  }
  if (ws.googleConnections.length) {
    await db.googleConnection.updateMany({ where: { workspaceId }, data: { lastSyncedAt: new Date() } });
  }
  return { newReviews };
}

/** Imports new reviews for one branch and runs classification/auto-reply on them. Returns how many were new. */
export async function syncLocationReviews(location: { id: string; workspaceId: string; googleAccountName: string | null; googleLocationName: string | null }, client: GbpClient) {
  if (!location.googleAccountName || !location.googleLocationName) return 0;
  const workspaceId = location.workspaceId;
  let newReviews = 0;
  const reviews = await client.listReviews(location.googleAccountName, location.googleLocationName);
  for (const r of reviews) {
    const exists = await db.conversation.findUnique({
      where: { workspaceId_channel_externalId: { workspaceId, channel: "GOOGLE_REVIEW", externalId: r.name } },
    });
    if (exists) continue;
    const conv = await db.conversation.create({
      data: {
        workspaceId, locationId: location.id, channel: "GOOGLE_REVIEW", externalId: r.name,
        authorName: r.reviewer, rating: r.starRating, body: r.comment, receivedAt: new Date(r.createTime),
        ...(r.reply ? { replyBody: r.reply, replyStatus: "SENT", repliedAt: new Date(r.createTime) } : {}),
      },
    });
    newReviews++;
    if (!r.reply) await processIncoming(conv.id);
  }
  return newReviews;
}

async function upsertLocation(workspaceId: string, connectionId: string | null, account: string, gl: GbpLocation, demo = false) {
  const existing = await db.location.findUnique({ where: { workspaceId_googleLocationName: { workspaceId, googleLocationName: gl.name } } });
  const data = {
    title: gl.title, primaryCategory: gl.primaryCategory, additionalCategories: gl.additionalCategories,
    address: gl.address, city: gl.city, country: gl.country, phone: gl.phone, websiteUrl: gl.websiteUrl,
    description: gl.description, hasHours: gl.hasHours, hasSpecialHours: gl.hasSpecialHours, verified: gl.verified,
    placeId: gl.placeId, mapsUri: gl.mapsUri, newReviewUri: gl.newReviewUri, openStatus: gl.openStatus,
    regularHours: (gl.regularHours ?? []) as unknown as Prisma.InputJsonValue,
    specialHours: (gl.specialHours ?? []) as unknown as Prisma.InputJsonValue,
    ...detailsData(gl),
  };
  if (!existing) {
    const created = await db.location.create({
      data: {
        workspaceId, connectionId, googleAccountName: account, googleLocationName: gl.name, timeZone: guessTimeZone(gl.country),
        languageCode: gl.country && ["AE", "SA", "EG", "QA", "KW"].includes(gl.country) ? "ar" : "en",
        photoCount: gl.title.length % 30, lastPhotoAt: new Date(Date.now() - 40 * 86_400_000), ...data,
      },
    });
    if (gl.hasGoogleUpdates) {
      await db.guardianEvent.create({ data: { locationId: created.id, kind: "GOOGLE_UPDATE" } });
      await notify({ workspaceId, event: "GUARDIAN_ALERT", locationId: created.id, title: `Google suggested edits on ${created.title}`, body: "Review and accept or reject them before they go live.", link: `/app/locations` });
    }
    return created;
  }
  // Demo data never changes, so keep what the user edited instead of resetting it on every sync.
  if (demo) return existing;
  // Profile Guardian: detect changes made outside OctaPlaces and Google-suggested edits.
  const watched: (keyof typeof data)[] = ["title", "phone", "websiteUrl", "address", "primaryCategory"];
  for (const f of watched) {
    const before = existing[f] as string | null;
    const after = data[f] as string | undefined;
    if ((before ?? "") !== (after ?? "")) {
      await db.guardianEvent.create({ data: { locationId: existing.id, kind: "FIELD_CHANGED", field: f, oldValue: before, newValue: after ?? null } });
      await notify({ workspaceId, event: "GUARDIAN_ALERT", locationId: existing.id, title: `${existing.title}: ${f} changed`, body: `"${before ?? ""}" → "${after ?? ""}"`, link: `/app/locations` });
    }
  }
  if (existing.verified && !gl.verified) {
    await db.guardianEvent.create({ data: { locationId: existing.id, kind: "UNVERIFIED" } });
    await notify({ workspaceId, event: "GUARDIAN_ALERT", locationId: existing.id, title: `${existing.title} lost verification`, body: "Re-verify the profile in Google to keep it visible.", link: `/app/locations` });
  }
  if (gl.hasGoogleUpdates) {
    const open = await db.guardianEvent.findFirst({ where: { locationId: existing.id, kind: "GOOGLE_UPDATE", resolvedAt: null } });
    if (!open) {
      await db.guardianEvent.create({ data: { locationId: existing.id, kind: "GOOGLE_UPDATE" } });
      await notify({ workspaceId, event: "GUARDIAN_ALERT", locationId: existing.id, title: `Google suggested edits on ${existing.title}`, body: "Review and accept or reject them before they go live.", link: `/app/locations` });
    }
  }
  return db.location.update({ where: { id: existing.id }, data });
}

function detailsData(gl: GbpLocation) {
  const d = gl.details;
  if (!d) return {};
  return {
    storeCode: d.storeCode ?? null,
    labels: d.labels,
    primaryCategoryId: d.primaryCategory?.id ?? null,
    additionalCategoryIds: d.additionalCategories.map((c) => c.id),
    postalAddress: d.address ? (d.address as unknown as Prisma.InputJsonValue) : Prisma.DbNull,
    serviceArea: d.serviceArea ? (d.serviceArea as unknown as Prisma.InputJsonValue) : Prisma.DbNull,
    openingDate: d.openingDate ?? null,
    additionalPhones: d.additionalPhones,
    moreHours: d.moreHours as unknown as Prisma.InputJsonValue,
    serviceItems: d.serviceItems as unknown as Prisma.InputJsonValue,
    servicesCount: d.serviceItems.length,
    canHaveFoodMenus: d.canHaveFoodMenus,
  };
}

/** Classify a new review/message and apply auto-reply rules. */
export async function processIncoming(conversationId: string) {
  const conv = await db.conversation.findUniqueOrThrow({ where: { id: conversationId }, include: { location: true, workspace: true } });
  const ai = getAi();
  const review = { body: conv.body, rating: conv.rating, authorName: conv.authorName, businessName: conv.location.title, businessCategory: conv.location.primaryCategory };
  const c = await ai.classify(review);
  await db.conversation.update({ where: { id: conv.id }, data: { category: c.category, sentiment: c.sentiment, language: c.language } });

  if (conv.rating !== null && conv.rating <= 2) {
    await notify({ workspaceId: conv.workspaceId, event: "NEGATIVE_REVIEW", locationId: conv.locationId, title: `${conv.rating}★ review at ${conv.location.title}`, body: conv.body.slice(0, 200), link: `/app/inbox?c=${conv.id}` });
  } else {
    await notify({ workspaceId: conv.workspaceId, event: conv.channel === "GOOGLE_REVIEW" ? "NEW_REVIEW" : "NEW_MESSAGE", locationId: conv.locationId, title: `New ${conv.rating ?? ""}★ review at ${conv.location.title}`, body: conv.body.slice(0, 200), link: `/app/inbox?c=${conv.id}` });
  }

  const [rules, templates, keywords] = await Promise.all([
    db.autoReplyRule.findMany({ where: { workspaceId: conv.workspaceId, channel: conv.channel } }),
    db.replyTemplate.findMany({ where: { workspaceId: conv.workspaceId } }),
    db.keyword.findMany({ where: { locationId: conv.locationId }, orderBy: { priority: "desc" }, take: 5 }),
  ]);
  const d = decide({ rating: conv.rating, classification: c, rules, templates, authorName: conv.authorName, businessName: conv.location.title, fallbackLanguage: conv.workspace.defaultLocale });

  if (d.action === "escalate") {
    await notify({ workspaceId: conv.workspaceId, event: "NEEDS_HUMAN", locationId: conv.locationId, title: `Needs a human: ${conv.location.title}`, body: conv.body.slice(0, 200), link: `/app/inbox?c=${conv.id}` });
    return;
  }
  if (d.action === "none") return;

  const body = d.action === "preset" ? d.body : await ai.draftReply(review, { tone: "warm", keywords: keywords.map((k) => k.term), language: c.language });
  // Posting without a human needs the owner's explicit consent (Google API policy); otherwise keep it as a draft.
  if (d.send && conv.workspace.autoSendConsentAt) {
    await sendReply(conv.id, body, { actorType: "ai" });
  } else {
    await db.conversation.update({ where: { id: conv.id }, data: { replyBody: body, replyStatus: "DRAFT", aiGenerated: true } });
    await notify({ workspaceId: conv.workspaceId, event: "REPLY_AWAITING_APPROVAL", locationId: conv.locationId, title: `AI reply ready for approval`, body: body.slice(0, 200), link: `/app/inbox?c=${conv.id}` });
  }
}

export async function sendReply(conversationId: string, body: string, by: { actorType: "user" | "ai"; userId?: string }) {
  const conv = await db.conversation.findUniqueOrThrow({ where: { id: conversationId }, include: { workspace: true, location: { include: { connection: true } } } });
  if (conv.channel !== "GOOGLE_REVIEW") throw new Error(`Channel ${conv.channel} is not connected yet`);
  const client = gbpClientFor({ demoMode: conv.workspace.demoMode, encryptedRefreshToken: conv.location.connection?.encryptedRefreshToken });
  try {
    await client.replyToReview(conv.externalId, body);
  } catch (err) {
    await db.conversation.update({ where: { id: conv.id }, data: { replyBody: body, replyStatus: "FAILED" } });
    throw err;
  }
  await db.conversation.update({
    where: { id: conv.id },
    data: { replyBody: body, replyStatus: "SENT", repliedAt: new Date(), repliedById: by.userId ?? null, aiGenerated: by.actorType === "ai" },
  });
  await audit({ workspaceId: conv.workspaceId, actorId: by.userId, actorType: by.actorType, action: "review.reply", entity: "Conversation", entityId: conv.id, after: { body } });
  await refreshLocationStats(conv.locationId);
}

export async function refreshLocationStats(locationId: string) {
  const convs = await db.conversation.findMany({ where: { locationId, channel: "GOOGLE_REVIEW" } });
  const rated = convs.filter((c) => c.rating);
  const replied = convs.filter((c) => c.replyStatus === "SENT" && c.repliedAt);
  const hours = replied.map((c) => (c.repliedAt!.getTime() - c.receivedAt.getTime()) / 3_600_000).sort((a, b) => a - b);
  await db.location.update({
    where: { id: locationId },
    data: {
      reviewCount: convs.length,
      averageRating: rated.length ? rated.reduce((s, c) => s + (c.rating ?? 0), 0) / rated.length : null,
      replyRate: convs.length ? replied.length / convs.length : null,
      medianReplyHours: hours.length ? hours[Math.floor(hours.length / 2)] : null,
    },
  });
}

function guessTimeZone(country?: string): string {
  const map: Record<string, string> = { AE: "Asia/Dubai", SA: "Asia/Riyadh", EG: "Africa/Cairo", GB: "Europe/London", US: "America/New_York", QA: "Asia/Qatar", KW: "Asia/Kuwait", TR: "Europe/Istanbul", FR: "Europe/Paris", DE: "Europe/Berlin", IN: "Asia/Kolkata" };
  return (country && map[country]) || "UTC";
}
