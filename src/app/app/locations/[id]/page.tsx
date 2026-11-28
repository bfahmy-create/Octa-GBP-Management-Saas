import { getTranslations, getLocale } from "next-intl/server";
import { requireCtx } from "@/lib/auth/session";
import { db } from "@/lib/db";
import { can } from "@/lib/rbac";
import { WEEKDAYS, type HoursPeriod, type SpecialHours } from "@/lib/google/client";
import { ACTION_LINK_TYPES, type ActionLink, type CategoryDetails, type GoogleSuggestion, type MoreHours, type PostalAddress, type ServiceArea } from "@/lib/google/types";
import { profileApiFor } from "@/lib/google/profile-api";
import { placesConfigured } from "@/lib/google/places";
import { countryOptions } from "@/lib/countries";
import { saveProfileAction, trackWebsiteAction, searchCategoriesAction, searchPlacesAction, resolveSuggestionAction } from "@/app/actions/profile";
import { quickLinkAction } from "@/app/actions/links";
import { CopyButton } from "@/components/CopyButton";
import { Flash } from "@/components/Flash";
import { CategoryPicker } from "@/components/profile/CategoryPicker";
import { ServiceAreaPicker } from "@/components/profile/ServiceAreaPicker";

const ERRORS = ["url", "google", "nolink", "area"];

function WeekRows({ prefix, hours, t }: { prefix: string; hours: HoursPeriod[]; t: (k: string) => string }) {
  return (
    <div className="space-y-2">
      {WEEKDAYS.map((day) => {
        const h = hours.find((p) => p.day === day);
        return (
          <div key={day} className="grid grid-cols-[7rem_auto_1fr] items-center gap-3 text-sm">
            <span className="font-medium">{t(`profile.day.${day}`)}</span>
            <label className="flex items-center gap-1.5"><input type="checkbox" name={`${prefix}${day}.closed`} defaultChecked={!h} /> {t("profile.closed")}</label>
            <span className="flex items-center gap-2" dir="ltr">
              <input type="time" name={`${prefix}${day}.open`} defaultValue={h?.open ?? "09:00"} aria-label={`${t(`profile.day.${day}`)} ${t("profile.opens")}`} className="input w-32" />
              –
              <input type="time" name={`${prefix}${day}.close`} defaultValue={h?.close === "24:00" ? "23:59" : (h?.close ?? "17:00")} aria-label={`${t(`profile.day.${day}`)} ${t("profile.closes")}`} className="input w-32" />
            </span>
          </div>
        );
      })}
    </div>
  );
}

export default async function LocationProfile({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ saved?: string; error?: string }> }) {
  const ctx = await requireCtx();
  const t = await getTranslations();
  const locale = await getLocale();
  const { id } = await params;
  const sp = await searchParams;
  const loc = await db.location.findFirstOrThrow({ where: { id, workspaceId: ctx.workspace.id }, include: { connection: true } });
  const canEdit = can(ctx.role, "locations.edit");
  const canLinks = can(ctx.role, "links.manage");
  const hours = (loc.regularHours as unknown as HoursPeriod[] | null) ?? [];
  const special = (loc.specialHours as unknown as SpecialHours[] | null) ?? [];
  const more = (loc.moreHours as unknown as MoreHours[] | null) ?? [];
  const address = (loc.postalAddress as unknown as PostalAddress | null) ?? (loc.country ? { regionCode: loc.country, locality: loc.city ?? undefined, addressLines: loc.address ? [loc.address] : [] } : null);
  const area = (loc.serviceArea as unknown as ServiceArea | null) ?? null;
  const links = (loc.actionLinks as unknown as ActionLink[] | null) ?? (loc.bookingUrl ? [{ type: "APPOINTMENT" as const, uri: loc.bookingUrl }] : []);
  const suggestion = await db.guardianEvent.findFirst({ where: { locationId: id, kind: "GOOGLE_UPDATE", resolvedAt: null } });
  const suggestions = ((suggestion?.details as unknown as { fields?: GoogleSuggestion[] } | null)?.fields ?? []);

  // Extra hour types (delivery, takeout, senior hours...) depend on the categories.
  let catDetails: CategoryDetails[] = [];
  const catIds = [loc.primaryCategoryId, ...loc.additionalCategoryIds].filter(Boolean) as string[];
  try {
    catDetails = await profileApiFor({ demoMode: ctx.workspace.demoMode, encryptedRefreshToken: loc.connection?.encryptedRefreshToken }).categoryDetails(catIds, loc.country ?? "US", locale);
  } catch (err) {
    console.error("[profile] category details failed", err);
  }
  const hourTypes = [...new Map([...catDetails.flatMap((c) => c.moreHoursTypes), ...more.map((m) => ({ id: m.typeId, name: m.typeId }))].map((h) => [h.id, h])).values()];
  const primary = loc.primaryCategoryId ? { id: loc.primaryCategoryId, name: loc.primaryCategory ?? loc.primaryCategoryId } : undefined;
  const additional = loc.additionalCategoryIds.map((cid, i) => ({ id: cid, name: loc.additionalCategories[i] ?? cid }));
  const countries = countryOptions(locale);

  const quick = [
    { kind: "review" as const, url: loc.newReviewUri, label: t("profile.reviewLink"), help: t("profile.reviewLinkHelp") },
    { kind: "maps" as const, url: loc.mapsUri, label: t("profile.mapsLink"), help: t("profile.mapsLinkHelp") },
  ];

  return (
    <div className="space-y-6">
      <Flash ok={sp.saved ? t("profile.saved") : null} error={sp.error ? t(`profile.error_${ERRORS.includes(sp.error) ? sp.error : "google"}`) : null} />

      {suggestion && (
        <section className="card space-y-3 border-amber-300">
          <h2 className="h2">{t("profile.suggestionsTitle")}</h2>
          <p className="muted text-sm">{t("profile.suggestionsHelp")}</p>
          {suggestions.length === 0 && <p className="text-sm">{t("profile.suggestionsLoading")}</p>}
          {suggestions.map((s) => (
            <div key={s.field} className="grid gap-2 border-t border-slate-100 pt-3 text-sm md:grid-cols-[8rem_1fr_1fr_auto]">
              <b>{t(`profile.field.${s.field}`)}</b>
              <span><span className="muted block text-xs">{t("profile.yours")}</span><span dir="auto">{s.ours || "–"}</span></span>
              <span><span className="muted block text-xs">{t("profile.google")}</span><span dir="auto">{s.google || "–"}</span></span>
              {canEdit && (
                <span className="flex gap-2">
                  <form action={resolveSuggestionAction.bind(null, loc.id, suggestion.id, s.field, "ours")}><button className="btn-secondary px-3 py-1 text-sm">{t("profile.keepMine")}</button></form>
                  {["title", "phone", "websiteUrl", "description", "regularHours"].includes(s.field) && (
                    <form action={resolveSuggestionAction.bind(null, loc.id, suggestion.id, s.field, "google")}><button className="btn-ghost px-3 py-1 text-sm">{t("profile.acceptGoogle")}</button></form>
                  )}
                </span>
              )}
            </div>
          ))}
        </section>
      )}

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
            <h2 className="h2">{t("profile.business")}</h2>
            <div>
              <label className="label" htmlFor="title">{t("profile.name")}</label>
              <input id="title" name="title" dir="auto" required maxLength={120} defaultValue={loc.title} className="input" />
              <p className="muted mt-1 text-xs">{t("profile.nameHelp")}</p>
            </div>
            <div>
              <span className="label">{t("profile.categories")}</span>
              <CategoryPicker
                initial={{ primary, additional }}
                search={searchCategoriesAction.bind(null, loc.id)}
                disabled={!canEdit}
                labels={{ primary: t("profile.primaryCategory"), additional: t("profile.additionalCategories"), search: t("profile.searchCategory"), makePrimary: t("profile.makePrimary"), add: t("profile.add"), remove: t("profile.remove"), none: "–", max: t("profile.maxCategories"), searching: t("profile.searching") }}
              />
              <p className="muted mt-1 text-xs">{t("profile.categoriesHelp")}</p>
            </div>
            <div>
              <label className="label" htmlFor="description">{t("profile.description")}</label>
              <textarea id="description" name="description" dir="auto" maxLength={750} defaultValue={loc.description ?? ""} className="input min-h-28" />
              <p className="muted mt-1 text-xs">{t("profile.descriptionHelp")}</p>
            </div>
            <div className="grid gap-4 md:grid-cols-3">
              <div>
                <label className="label" htmlFor="openingDate">{t("profile.openingDate")}</label>
                <input id="openingDate" name="openingDate" type="month" dir="ltr" defaultValue={(loc.openingDate ?? "").slice(0, 7)} className="input" />
              </div>
              <div>
                <label className="label" htmlFor="storeCode">{t("profile.storeCode")}</label>
                <input id="storeCode" name="storeCode" dir="ltr" maxLength={64} defaultValue={loc.storeCode ?? ""} className="input" />
              </div>
              <div>
                <label className="label" htmlFor="labels">{t("profile.labels")}</label>
                <input id="labels" name="labels" dir="auto" defaultValue={loc.labels.join(", ")} className="input" placeholder={t("profile.labelsPlaceholder")} />
              </div>
            </div>
            <p className="muted text-xs">{t("profile.internalHelp")}</p>
          </section>

          <section className="card space-y-4">
            <h2 className="h2">{t("profile.contact")}</h2>
            <div className="grid gap-4 md:grid-cols-3">
              <div><label className="label" htmlFor="phone">{t("profile.phone")}</label><input id="phone" name="phone" type="tel" dir="ltr" defaultValue={loc.phone ?? ""} className="input" /></div>
              <div><label className="label" htmlFor="phone2">{t("profile.phoneExtra")}</label><input id="phone2" name="phone2" type="tel" dir="ltr" defaultValue={loc.additionalPhones[0] ?? ""} className="input" /></div>
              <div><label className="label" htmlFor="phone3">{t("profile.phoneExtra")}</label><input id="phone3" name="phone3" type="tel" dir="ltr" defaultValue={loc.additionalPhones[1] ?? ""} className="input" /></div>
            </div>
            <div className="grid gap-4 md:grid-cols-2">
              <div>
                <label className="label" htmlFor="websiteUrl">{t("profile.website")}</label>
                <input id="websiteUrl" name="websiteUrl" type="url" dir="ltr" defaultValue={loc.websiteUrl ?? ""} className="input" />
              </div>
              <div>
                <label className="label" htmlFor="openStatus">{t("profile.status")}</label>
                <select id="openStatus" name="openStatus" defaultValue={loc.openStatus ?? "OPEN"} className="input">
                  <option value="OPEN">{t("profile.open")}</option>
                  <option value="CLOSED_TEMPORARILY">{t("profile.closedTemporarily")}</option>
                  <option value="CLOSED_PERMANENTLY">{t("profile.closedPermanently")}</option>
                </select>
                <p className="muted mt-1 text-xs">{t("profile.statusHelp")}</p>
              </div>
            </div>
          </section>

          <section className="card space-y-4">
            <h2 className="h2">{t("profile.location")}</h2>
            <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="showAddress" defaultChecked={Boolean(address)} /> {t("profile.showAddress")}</label>
            <p className="muted -mt-2 text-xs">{t("profile.showAddressHelp")}</p>
            <div className="grid gap-3 md:grid-cols-2">
              <div><label className="label" htmlFor="addr.line1">{t("profile.addressLine1")}</label><input id="addr.line1" name="addr.line1" dir="auto" defaultValue={address?.addressLines[0] ?? ""} className="input" /></div>
              <div><label className="label" htmlFor="addr.line2">{t("profile.addressLine2")}</label><input id="addr.line2" name="addr.line2" dir="auto" defaultValue={address?.addressLines.slice(1).join(", ") ?? ""} className="input" /></div>
              <div><label className="label" htmlFor="addr.city">{t("profile.city")}</label><input id="addr.city" name="addr.city" dir="auto" defaultValue={address?.locality ?? ""} className="input" /></div>
              <div><label className="label" htmlFor="addr.area">{t("profile.region")}</label><input id="addr.area" name="addr.area" dir="auto" defaultValue={address?.administrativeArea ?? ""} className="input" /></div>
              <div><label className="label" htmlFor="addr.postal">{t("profile.postalCode")}</label><input id="addr.postal" name="addr.postal" dir="ltr" defaultValue={address?.postalCode ?? ""} className="input" /></div>
              <div>
                <label className="label" htmlFor="addr.country">{t("profile.country")}</label>
                <select id="addr.country" name="addr.country" defaultValue={address?.regionCode ?? loc.country ?? ""} className="input">
                  <option value="">–</option>
                  {countries.map((c) => <option key={c.code} value={c.code}>{c.name}</option>)}
                </select>
              </div>
            </div>
            <p className="muted text-xs">{t("profile.addressHelp")}</p>

            <div className="space-y-2 border-t border-slate-100 pt-3">
              <h3 className="font-semibold">{t("profile.serviceAreas")}</h3>
              <p className="muted text-xs">{t("profile.serviceAreasHelp")}</p>
              {(area?.places ?? []).length > 0 && (
                <ul className="flex flex-wrap gap-3 text-sm">
                  {area!.places.map((p, i) => (
                    <li key={p.placeId} className="flex items-center gap-2 rounded-lg border border-slate-200 px-2 py-1">
                      {p.placeName}
                      <label className="flex items-center gap-1 text-xs text-red-700"><input type="checkbox" name={`area.${i}.remove`} /> {t("profile.remove")}</label>
                    </li>
                  ))}
                </ul>
              )}
              {canEdit && (ctx.workspace.demoMode || placesConfigured()) ? (
                <ServiceAreaPicker
                  search={searchPlacesAction.bind(null, loc.id)}
                  existingIds={(area?.places ?? []).map((p) => p.placeId)}
                  labels={{ search: t("profile.searchArea"), add: t("profile.add"), remove: t("profile.remove"), searching: t("profile.searching"), noResults: t("profile.noResults") }}
                />
              ) : canEdit ? (
                <p className="rounded-md bg-amber-50 p-2 text-xs text-amber-800">{t("profile.areasNeedKey")}</p>
              ) : null}
            </div>
          </section>

          <section className="card space-y-3">
            <h2 className="h2">{t("profile.hours")}</h2>
            <p className="muted text-xs">{t("profile.hoursHelp", { tz: loc.timeZone })}</p>
            <WeekRows prefix="" hours={hours} t={t} />
          </section>

          {hourTypes.length > 0 && (
            <section className="card space-y-3">
              <h2 className="h2">{t("profile.moreHours")}</h2>
              <p className="muted text-xs">{t("profile.moreHoursHelp")}</p>
              <input type="hidden" name="more.types" value={hourTypes.map((h) => h.id).join(",")} />
              {hourTypes.map((ht) => {
                const m = more.find((x) => x.typeId === ht.id);
                return (
                  <details key={ht.id} open={Boolean(m)} className="rounded-lg border border-slate-200 p-3">
                    <summary className="cursor-pointer font-medium">{ht.name}{m ? " ✓" : ""}</summary>
                    <label className="my-2 flex items-center gap-2 text-sm"><input type="checkbox" name={`more.${ht.id}.on`} defaultChecked={Boolean(m)} /> {t("profile.moreHoursOn", { name: ht.name })}</label>
                    <WeekRows prefix={`more.${ht.id}.`} hours={m?.periods ?? hours} t={t} />
                  </details>
                );
              })}
            </section>
          )}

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
              <input type="time" name="special.new.open" defaultValue="10:00" aria-label={t("profile.opens")} className="input w-32" />
              <input type="time" name="special.new.close" defaultValue="16:00" aria-label={t("profile.closes")} className="input w-32" />
            </div>
          </section>

          <section className="card space-y-3">
            <h2 className="h2">{t("profile.actionLinks")}</h2>
            <p className="muted text-xs">{t("profile.actionLinksHelp")}</p>
            <div className="grid gap-3 md:grid-cols-2">
              {ACTION_LINK_TYPES.map((type) => (
                <div key={type}>
                  <label className="label" htmlFor={`link.${type}`}>{t(`profile.link.${type}`)}</label>
                  <input id={`link.${type}`} name={`link.${type}`} type="url" dir="ltr" placeholder="https://" defaultValue={links.find((l) => l.type === type)?.uri ?? ""} className="input" />
                </div>
              ))}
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
