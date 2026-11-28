import Link from "next/link";
import { getTranslations, getLocale } from "next-intl/server";
import { requireCtx } from "@/lib/auth/session";
import { db } from "@/lib/db";
import { can, locationFilter } from "@/lib/rbac";
import { scoreProfile } from "@/lib/score";
import { googleConfigured } from "@/lib/google/oauth";
import { formatInZone } from "@/lib/time";
import { addGroup, resolveGuardian } from "@/app/actions/app";
import { SyncButton } from "@/components/SyncButton";
import { GroupSelect, ManagedToggle } from "./LocationRow";

export default async function LocationsPage({ searchParams }: { searchParams: Promise<{ google?: string }> }) {
  const ctx = await requireCtx();
  const t = await getTranslations();
  const locale = await getLocale();
  const { google } = await searchParams;
  const canEdit = can(ctx.role, "locations.edit");
  const [locations, groups, connections] = await Promise.all([
    db.location.findMany({
      where: { workspaceId: ctx.workspace.id, ...locationFilter(ctx.scope) },
      include: { keywords: true, guardianEvents: { where: { resolvedAt: null }, orderBy: { createdAt: "desc" } } },
      orderBy: { title: "asc" },
    }),
    db.locationGroup.findMany({ where: { workspaceId: ctx.workspace.id } }),
    db.googleConnection.findMany({ where: { workspaceId: ctx.workspace.id } }),
  ]);
  const alerts = locations.flatMap((l) => l.guardianEvents.map((e) => ({ l, e })));

  return (
    <div className="space-y-6">
      <h1 className="h1">{t("locations.title")}</h1>

      <section className="card space-y-3">
        <p className="text-slate-700">{t("locations.connectHelp")}</p>
        {(google === "not_configured" || !googleConfigured()) && <p className="rounded-md bg-amber-50 p-2 text-sm text-amber-800">{t("locations.notConfigured")}</p>}
        {google && google !== "not_configured" && <p className="rounded-md bg-slate-100 p-2 text-sm">Google: {google}</p>}
        <div className="flex flex-wrap gap-3">
          {can(ctx.role, "google.connect") && <a href="/api/google/connect" className="btn-primary">{t("locations.connectGoogle")}</a>}
          {ctx.workspace.demoMode && canEdit && <SyncButton label={t("locations.loadDemo")} />}
          {!ctx.workspace.demoMode && canEdit && <SyncButton />}
          {canEdit && ctx.scope.allLocations && <Link href="/app/locations/new" className="btn-secondary">+ {t("newLocation.button")}</Link>}
        </div>
        {connections.length > 0 && (
          <div>
            <h2 className="h2 mt-2">{t("locations.connected")}</h2>
            <ul className="text-sm">
              {connections.map((c) => (
                <li key={c.id}>{c.googleEmail} · {c.status} · {t("locations.lastSync")}: {c.lastSyncedAt ? formatInZone(c.lastSyncedAt, ctx.user.timeZone, locale) : "–"}</li>
              ))}
            </ul>
          </div>
        )}
      </section>

      {alerts.length > 0 && (
        <section className="card border-amber-300">
          <h2 className="h2 mb-2">{t("locations.guardian")}</h2>
          <ul className="space-y-2">
            {alerts.map(({ l, e }) => (
              <li key={e.id} className="flex items-center justify-between gap-3 text-sm">
                <span>
                  <b>{l.title}</b>:{" "}
                  {e.kind === "FIELD_CHANGED"
                    ? t("locations.fieldChanged", { field: e.field ?? "", old: e.oldValue ?? "", new: e.newValue ?? "" })
                    : e.kind === "GOOGLE_UPDATE" ? t("locations.googleUpdate") : t("locations.lostVerification")}
                </span>
                {canEdit && <form action={resolveGuardian.bind(null, e.id)}><button className="btn-secondary">{t("locations.resolve")}</button></form>}
              </li>
            ))}
          </ul>
        </section>
      )}

      {locations.length > 0 && (
        <section className="card overflow-x-auto p-0">
          <table className="table">
            <thead>
              <tr>
                <th>{t("locations.managed")}</th><th>{t("common.location")}</th><th>{t("locations.city")}</th>
                <th>{t("locations.group")}</th><th>{t("locations.rating")}</th><th>{t("locations.score")}</th><th>{t("common.timeZone")}</th>
              </tr>
            </thead>
            <tbody>
              {locations.map((l) => (
                <tr key={l.id}>
                  <td><ManagedToggle id={l.id} managed={l.managed} disabled={!canEdit} /></td>
                  <td>
                    <Link href={`/app/locations/${l.id}`} className="font-semibold text-indigo-700 hover:underline">{l.title}</Link>
                    <span className="muted block">{l.primaryCategory}</span>
                    {!l.verified && <span className="badge bg-red-50 text-red-700">{t("locations.unverified")}</span>}
                    {l.guardianEvents.length > 0 && <span className="badge ms-1 bg-amber-50 text-amber-800">⚠ {l.guardianEvents.length}</span>}
                  </td>
                  <td>{l.city}{l.country ? `, ${l.country}` : ""}</td>
                  <td><GroupSelect id={l.id} groupId={l.groupId} groups={groups} disabled={!canEdit} /></td>
                  <td>{l.averageRating ? `${l.averageRating.toFixed(1)} ★ (${l.reviewCount})` : "–"}</td>
                  <td><b>{scoreProfile({ ...l, keywords: l.keywords.map((k) => k.term) }).score}</b>/100</td>
                  <td className="muted">{l.timeZone}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className="muted p-3">{t("locations.managedHelp")}</p>
        </section>
      )}

      {canEdit && (
        <form action={addGroup} className="flex max-w-md gap-2">
          <input name="name" className="input" placeholder={t("locations.newGroup")} />
          <button className="btn-secondary whitespace-nowrap">{t("locations.addGroup")}</button>
        </form>
      )}
    </div>
  );
}
