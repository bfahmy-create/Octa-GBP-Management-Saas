import Link from "next/link";
import { getTranslations, getLocale } from "next-intl/server";
import { requirePermission } from "@/lib/auth/session";
import { db } from "@/lib/db";
import { countryOptions } from "@/lib/countries";
import { createLocationAction, searchNewCategoriesAction } from "@/app/actions/profile-extra";
import { CategoryPicker } from "@/components/profile/CategoryPicker";
import { Flash } from "@/components/Flash";

const ERRORS = ["missing", "url", "google", "connection", "scope"];

export default async function NewLocationPage({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  const ctx = await requirePermission("locations.edit");
  const t = await getTranslations();
  const locale = await getLocale();
  const sp = await searchParams;
  const [connections, first] = await Promise.all([
    db.googleConnection.findMany({ where: { workspaceId: ctx.workspace.id, status: "active" } }),
    db.location.findFirst({ where: { workspaceId: ctx.workspace.id, country: { not: null } }, select: { country: true } }),
  ]);
  const region = first?.country ?? "US";
  const countries = countryOptions(locale);

  return (
    <div className="max-w-3xl space-y-5">
      <Link href="/app/locations" className="muted hover:underline">← {t("nav.locations")}</Link>
      <h1 className="h1">{t("newLocation.title")}</h1>
      <p className="muted">{t("newLocation.help")}</p>
      <Flash error={sp.error ? t(`newLocation.error_${ERRORS.includes(sp.error) ? sp.error : "google"}`) : null} />
      {!ctx.workspace.demoMode && connections.length === 0 ? (
        <p className="rounded-md bg-amber-50 p-3 text-sm text-amber-800">{t("newLocation.connectFirst")}</p>
      ) : (
        <form action={createLocationAction} className="card space-y-4">
          {connections.length > 1 && (
            <div>
              <label className="label" htmlFor="connectionId">{t("newLocation.account")}</label>
              <select id="connectionId" name="connectionId" className="input">{connections.map((c) => <option key={c.id} value={c.id}>{c.googleEmail}</option>)}</select>
            </div>
          )}
          {connections.length === 1 && <input type="hidden" name="connectionId" value={connections[0].id} />}
          <div>
            <label className="label" htmlFor="title">{t("profile.name")}</label>
            <input id="title" name="title" dir="auto" required maxLength={120} className="input" />
            <p className="muted mt-1 text-xs">{t("profile.nameHelp")}</p>
          </div>
          <div>
            <span className="label">{t("profile.categories")}</span>
            <CategoryPicker
              initial={{ additional: [] }}
              search={searchNewCategoriesAction.bind(null, region)}
              labels={{ primary: t("profile.primaryCategory"), additional: t("profile.additionalCategories"), search: t("profile.searchCategory"), makePrimary: t("profile.makePrimary"), add: t("profile.add"), remove: t("profile.remove"), none: "–", max: t("profile.maxCategories"), searching: t("profile.searching") }}
            />
          </div>
          <div className="grid gap-3 md:grid-cols-2">
            <div><label className="label" htmlFor="addr.line1">{t("profile.addressLine1")}</label><input id="addr.line1" name="addr.line1" dir="auto" required className="input" /></div>
            <div><label className="label" htmlFor="addr.line2">{t("profile.addressLine2")}</label><input id="addr.line2" name="addr.line2" dir="auto" className="input" /></div>
            <div><label className="label" htmlFor="addr.city">{t("profile.city")}</label><input id="addr.city" name="addr.city" dir="auto" className="input" /></div>
            <div><label className="label" htmlFor="addr.area">{t("profile.region")}</label><input id="addr.area" name="addr.area" dir="auto" className="input" /></div>
            <div><label className="label" htmlFor="addr.postal">{t("profile.postalCode")}</label><input id="addr.postal" name="addr.postal" dir="ltr" className="input" /></div>
            <div>
              <label className="label" htmlFor="addr.country">{t("profile.country")}</label>
              <select id="addr.country" name="addr.country" required defaultValue={region} className="input">
                {countries.map((c) => <option key={c.code} value={c.code}>{c.name}</option>)}
              </select>
            </div>
            <div><label className="label" htmlFor="phone">{t("profile.phone")}</label><input id="phone" name="phone" type="tel" dir="ltr" className="input" /></div>
            <div><label className="label" htmlFor="websiteUrl">{t("profile.website")}</label><input id="websiteUrl" name="websiteUrl" type="url" dir="ltr" placeholder="https://" className="input" /></div>
          </div>
          <p className="muted text-xs">{t("newLocation.next")}</p>
          <button className="btn-primary">{t("newLocation.create")}</button>
        </form>
      )}
    </div>
  );
}
