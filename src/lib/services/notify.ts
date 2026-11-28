// Notification fan-out. Each member chooses per event: channel(s), instant vs digest, quiet hours.
// In-app notifications are stored now; email/WhatsApp/Slack senders plug into deliver().

import { db } from "@/lib/db";
import { inQuietHours } from "@/lib/time";
import { can } from "@/lib/rbac";
import type { Role } from "@/lib/rbac";

export const EVENTS = [
  "NEW_REVIEW",
  "NEGATIVE_REVIEW",
  "NEEDS_HUMAN",
  "NEW_MESSAGE",
  "REPLY_AWAITING_APPROVAL",
  "GUARDIAN_ALERT",
  "POST_PUBLISHED",
  "POST_FAILED",
  "WEEKLY_REPORT",
  "TRIAL_ENDING",
] as const;
export type NotifyEvent = (typeof EVENTS)[number];

/** Defaults used until a member saves their own preferences. */
export const DEFAULT_PREFS: Record<NotifyEvent, { inApp: boolean; email: "INSTANT" | "DAILY" | "OFF" }> = {
  NEW_REVIEW: { inApp: true, email: "DAILY" },
  NEGATIVE_REVIEW: { inApp: true, email: "INSTANT" },
  NEEDS_HUMAN: { inApp: true, email: "INSTANT" },
  NEW_MESSAGE: { inApp: true, email: "INSTANT" },
  REPLY_AWAITING_APPROVAL: { inApp: true, email: "DAILY" },
  GUARDIAN_ALERT: { inApp: true, email: "INSTANT" },
  POST_PUBLISHED: { inApp: true, email: "OFF" },
  POST_FAILED: { inApp: true, email: "INSTANT" },
  WEEKLY_REPORT: { inApp: false, email: "INSTANT" },
  TRIAL_ENDING: { inApp: true, email: "INSTANT" },
};

const OWNER_EVENTS: NotifyEvent[] = ["TRIAL_ENDING"];

export async function notify(args: {
  workspaceId: string;
  event: NotifyEvent;
  title: string;
  body: string;
  link?: string;
  locationId?: string;
}) {
  const members = await db.membership.findMany({
    where: { workspaceId: args.workspaceId },
    include: { user: true, notificationPrefs: true, allowedLocations: true },
  });
  const now = new Date();
  for (const m of members) {
    if (OWNER_EVENTS.includes(args.event) && !can(m.role as Role, "billing.manage")) continue;
    if (args.locationId && !m.allLocations && !m.allowedLocations.some((l) => l.locationId === args.locationId)) continue;

    const prefs = m.notificationPrefs.filter((p) => p.event === args.event);
    const inApp = prefs.find((p) => p.channel === "IN_APP");
    const wantsInApp = inApp ? inApp.mode !== "OFF" : DEFAULT_PREFS[args.event].inApp;
    if (wantsInApp) {
      await db.notification.create({
        data: { workspaceId: args.workspaceId, userId: m.userId, event: args.event, title: args.title, body: args.body, link: args.link },
      });
    }
    const email = prefs.find((p) => p.channel === "EMAIL");
    const emailMode = email?.mode ?? DEFAULT_PREFS[args.event].email;
    if (emailMode === "INSTANT" && !inQuietHours(now, m.user.timeZone, email?.quietStart, email?.quietEnd)) {
      await deliverEmail(m.user.email, args.title, args.body, args.link);
    }
    // HOURLY/DAILY digests and quiet-hour deferrals are sent by the digest job (worker).
  }
}

async function deliverEmail(to: string, subject: string, body: string, link?: string) {
  // Plug in Resend/SES here. Until then, log so it is visible in development.
  if (process.env.NODE_ENV !== "test") console.info(`[email] to=${to} subject="${subject}" ${link ?? ""}\n${body}`);
}
