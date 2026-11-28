import Link from "next/link";
import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { requireCtx } from "@/lib/auth/session";
import { db } from "@/lib/db";
import { can, canAccessLocation } from "@/lib/rbac";
import { WEEKDAYS, type HoursPeriod, type SpecialHours } from "@/lib/google/client";
import { saveProfileAction, trackWebsiteAction } from "@/app/actions/profile";
import { quickLinkAction } from "@/app/actions/links";
import { CopyButton } from "@/components/CopyButton";

export default async function LocationProfile({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ saved?: string; error?: string }> }) {
  const ctx = await requireCtx();
  const t = await getTranslations();
  const { id } = await params;
  const sp = await searchParams;
  const loc = await db.location.findFirst({ where: { id, workspaceId: ctx.workspace.id } });
  if (!loc || !canAccessLocation(ctx.scope, id)) notFound();
  const canEdit = can(ctx.role, "locations.edit");
  const canLinks = can(ctx.role, "links.manage");
  const hours = (loc.regularHours as unknown as HoursPeriod[] | null) ?? [];
  const special = (loc.specialHours as unknown as SpecialHours[] | null) ?? [];
  const linkCount = await db.trackedLink.count({ where: { locationId: id, archivedAt: null } });

  const quick = [
    { kind: "review" as const, url: loc.newReviewUri, label: t("profile.reviewLink"), help: t("profile.reviewLinkHelp") },
    { kind: "maps" as const, url: loc.mapsUri, label: t("profile.mapsLink"), help: t("profile.mapsLinkHelp") },
  ];

  return (
    <div className="max-w-4xl space-y-6">
      <Link href="/app/locations" className="muted hover:underline">← {t("nav.locations")}</Link>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="h1">{loc.title}</h1>
          <p className="muted">{[loc.primaryCategory, loc.address, loc.city].filter(Boolean).join(" · ")}</p>
        </div>
        <div className="flex gap-2">
          <Link href={`/app/performance?loc=${loc.id}`} className="btn-secondary">{t("nav.performance")}</Link>
          <Link href={`/app/links?loc=${loc.id}`} className="btn-secondary">{t("nav.links")} ({linkCount})</Link>
        </div>
      </div>
      {sp.saved && <p className="rounded-md bg-emerald-50 p-3 text-emerald-800">{t("profile.saved")}</p>}
      {sp.error && <p className="rounded-md bg-red-50 p-3 text-red-800">{t(`profile.error_${["url", "google", "nolink"].includes(sp.error) ? sp.error : "google"}`)}</p>}

      <section className="card space-y-3">
        <h2 className="h2">{t("profile.shareLinks")}</h2>
        {quick.map((q) => (
          <div key={q.kind} className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3 last:border-0">
            <div className="min-w-0">
              <p className="font-medium">{q.label}</p>
              <p className="muted text-xs">{q.help}</p>
              {q.url ? <p className="truncate text-xs text-slate-500">{q.url}</p> : <p className="text-xs text-amber-700">{t("profile.notAvailable")}</p>}
            </div>
            {q.url && (
              <div className="flex gap-2">
                <CopyButton text={q.url} label={t("links.copy")} done={t("links.copied")} />
                {canLinks && <form action={quickLinkAction.bind(null, loc.id, q.kind, "qr_print")}><button className="btn-secondary px-3 py-1 text-sm">{t("profile.makeQr")}</button></form>}
                {canLinks && <form action={quickLinkAction.bind(null, loc.id, q.kind, "whatsapp")}><button className="btn-ghost px-3 py-1 text-sm">{t("profile.makeWhatsapp")}</button></form>}
              </div>
            )}
          </div>
        ))}
      </section>

      <form action={saveProfileAction.bind(null, loc.id)} className="space-y-6">
        <fieldset disabled={!canEdit} className="space-y-6">
          <section className="card space-y-4">
            <h2 className="h2">{t("profile.basics")}</h2>
            <div>
              <label className="label" htmlFor="description">{t("profile.description")}</label>
              <textarea id="description" name="description" dir="auto" maxLength={750} defaultValue={loc.description ?? ""} className="input min-h-28" />
              <p className="muted mt-1 text-xs">{t("profile.descriptionHelp")}</p>
            </div>
            <div className="grid gap-4 md:grid-cols-2">
              <div><label className="label" htmlFor="phone">{t("profile.phone")}</label><input id="phone" name="phone" dir="ltr" defaultValue={loc.phone ?? ""} className="input" /></div>
              <div>
                <label className="label" htmlFor="openStatus">{t("profile.status")}</label>
                <select id="openStatus" name="openStatus" defaultValue={loc.openStatus === "CLOSED_TEMPORARILY" ? "CLOSED_TEMPORARILY" : "OPEN"} className="input">
                  <option value="OPEN">{t("profile.open")}</option>
                  <option value="CLOSED_TEMPORARILY">{t("profile.closedTemporarily")}</option>
                </select>
              </div>
              <div>
                <label className="label" htmlFor="websiteUrl">{t("profile.website")}</label>
                <input id="websiteUrl" name="websiteUrl" type="url" dir="ltr" defaultValue={loc.websiteUrl ?? ""} className="input" />
              </div>
              <div>
                <label className="label" htmlFor="bookingUrl">{t("profile.booking")}</label>
                <input id="bookingUrl" name="bookingUrl" type="url" dir="ltr" defaultValue={loc.bookingUrl ?? ""} className="input" placeholder="https://" />
                <p className="muted mt-1 text-xs">{t("profile.bookingHelp")}</p>
              </div>
            </div>
          </section>

          <section className="card space-y-3">
            <h2 className="h2">{t("profile.hours")}</h2>
            <p className="muted text-xs">{t("profile.hoursHelp", { tz: loc.timeZone })}</p>
            <div className="space-y-2">
              {WEEKDAYS.map((day) => {
                const h = hours.find((p) => p.day === day);
                return (
                  <div key={day} className="grid grid-cols-[7rem_auto_1fr] items-center gap-3 text-sm">
                    <span className="font-medium">{t(`profile.day.${day}`)}</span>
                    <label className="flex items-center gap-1.5"><input type="checkbox" name={`${day}.closed`} defaultChecked={!h} /> {t("profile.closed")}</label>
                    <span className="flex items-center gap-2" dir="ltr">
                      <input type="time" name={`${day}.open`} defaultValue={h?.open ?? "09:00"} className="input w-32" />
                      –
                      <input type="time" name={`${day}.close`} defaultValue={h?.close === "24:00" ? "23:59" : (h?.close ?? "17:00")} className="input w-32" />
                    </span>
                  </div>
                );
              })}
            </div>
          </section>

          <section className="card space-y-3">
            <h2 className="h2">{t("profile.specialHours")}</h2>
            <p className="muted text-xs">{t("profile.specialHelp")}</p>
            {special.length > 0 && (
              <ul className="space-y-1 text-sm">
                {special.map((s, i) => (
                  <li key={`${s.date}-${i}`} className="flex items-center gap-3">
                    <span className="w-28 font-medium" dir="ltr">{s.date}</span>
                    <span>{s.closed ? t("profile.closedAllDay") : `${s.open} – ${s.close}`}</span>
                    <label className="flex items-center gap-1 text-xs text-red-700"><input type="checkbox" name={`special.${i}.remove`} /> {t("profile.remove")}</label>
                  </li>
                ))}
              </ul>
            )}
            <div className="flex flex-wrap items-center gap-2 text-sm" dir="ltr">
              <input type="date" name="special.new.date" className="input w-44" aria-label={t("profile.addDate")} />
              <label className="flex items-center gap-1.5"><input type="checkbox" name="special.new.closed" defaultChecked /> {t("profile.closedAllDay")}</label>
              <input type="time" name="special.new.open" defaultValue="10:00" className="input w-32" />
              <input type="time" name="special.new.close" defaultValue="16:00" className="input w-32" />
            </div>
          </section>

          {canEdit && <button className="btn-primary">{t("profile.saveToGoogle")}</button>}
        </fieldset>
      </form>

      {canEdit && canLinks && loc.websiteUrl && !loc.websiteUrl.includes("/l/") && (
        <section className="card space-y-2">
          <h2 className="h2">{t("profile.trackWebsite")}</h2>
          <p className="muted text-sm">{t("profile.trackWebsiteHelp")}</p>
          <form action={trackWebsiteAction.bind(null, loc.id)}><button className="btn-secondary">{t("profile.trackWebsiteButton")}</button></form>
        </section>
      )}
    </div>
  );
}
