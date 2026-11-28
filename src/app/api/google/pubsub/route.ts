// Push endpoint for Google Business Profile notifications (Notifications API -> Cloud Pub/Sub).
// The Pub/Sub push subscription must call /api/google/pubsub?token=<GOOGLE_PUBSUB_PUSH_TOKEN>.
// On a new or updated review we import it straight away (so alerts and auto-replies run within
// seconds instead of at the next 15-minute sync); other events refresh the branch's details.

import { db } from "@/lib/db";
import { gbpClientFor } from "@/lib/google/client";
import { profileApiFor } from "@/lib/google/profile-api";
import { syncLocationReviews, refreshLocationStats } from "@/lib/services/sync";
import { syncProfileExtras } from "@/lib/services/profile-sync";
import { notify } from "@/lib/services/notify";
import { decodePush, pushTokenOk } from "@/lib/google/pubsub";

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  if (!pushTokenOk(new URL(req.url).searchParams.get("token"))) return new Response("forbidden", { status: 403 });
  // Anything we can't use is acknowledged (204) so Pub/Sub does not retry it forever.
  const event = decodePush(await req.json().catch(() => null));
  const name = event?.location;
  if (!event || !name) return new Response(null, { status: 204 });
  const type = event.type;

  const locations = await db.location.findMany({
    where: { googleLocationName: name, managed: true, workspace: { googleAlerts: true, demoMode: false } },
    include: { connection: true },
  });
  for (const loc of locations) {
    if (!loc.connection || loc.connection.status !== "active") continue;
    const auth = { demoMode: false, encryptedRefreshToken: loc.connection.encryptedRefreshToken };
    try {
      if (type === "NEW_REVIEW" || type === "UPDATED_REVIEW") {
        await syncLocationReviews(loc, gbpClientFor(auth));
        await refreshLocationStats(loc.id);
      } else if (type === "DUPLICATE_LOCATION") {
        await db.guardianEvent.create({ data: { locationId: loc.id, kind: "DUPLICATE" } });
        await notify({ workspaceId: loc.workspaceId, event: "GUARDIAN_ALERT", locationId: loc.id, title: `Google found a duplicate of ${loc.title}`, body: "Check Google for a second listing of this branch and ask for it to be merged.", link: `/app/locations/${loc.id}` });
      } else {
        // GOOGLE_UPDATE, NEW_CUSTOMER_MEDIA, VOICE_OF_MERCHANT_UPDATED
        if (type === "GOOGLE_UPDATE" && !(await db.guardianEvent.findFirst({ where: { locationId: loc.id, kind: "GOOGLE_UPDATE", resolvedAt: null } }))) {
          await db.guardianEvent.create({ data: { locationId: loc.id, kind: "GOOGLE_UPDATE" } });
          await notify({ workspaceId: loc.workspaceId, event: "GUARDIAN_ALERT", locationId: loc.id, title: `Google suggested edits on ${loc.title}`, body: "Review and accept or reject them before they go live.", link: `/app/locations/${loc.id}` });
        }
        await syncProfileExtras(loc.id, profileApiFor(auth), { demo: false, force: true, hasGoogleUpdates: type === "GOOGLE_UPDATE" });
        if (type === "VOICE_OF_MERCHANT_UPDATED") {
          const fresh = await db.location.findUniqueOrThrow({ where: { id: loc.id } });
          const vom = fresh.voiceOfMerchant as { hasVoiceOfMerchant?: boolean } | null;
          if (vom && vom.hasVoiceOfMerchant === false && loc.verified) {
            await db.location.update({ where: { id: loc.id }, data: { verified: false } });
            await db.guardianEvent.create({ data: { locationId: loc.id, kind: "UNVERIFIED" } });
            await notify({ workspaceId: loc.workspaceId, event: "GUARDIAN_ALERT", locationId: loc.id, title: `${loc.title} lost control on Google`, body: "Google says this branch needs verification again.", link: `/app/locations/${loc.id}/verification` });
          }
        }
      }
    } catch (err) {
      console.error(`[pubsub] ${type} for ${name} failed`, err);
    }
  }
  return new Response(null, { status: 204 });
}
