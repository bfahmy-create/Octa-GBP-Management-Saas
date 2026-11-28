import Link from "next/link";
import { getLocale, getTranslations } from "next-intl/server";
import type { Prisma } from "@prisma/client";
import { requirePermission } from "@/lib/auth/session";
import { db } from "@/lib/db";
import { can, locationFilter } from "@/lib/rbac";
import { DESTINATION_KINDS, LINK_SOURCES, shortUrl } from "@/lib/links";
import { createLinksAction } from "@/app/actions/links";
import { LocationPicker } from "../posts/LocationPicker";
import { CopyButton } from "@/components/CopyButton";
import { BarList } from "@/components/charts";

export default async function LinksPage({ searchParams }: { searchParams: Promise<{ loc?: string; source?: string; archived?: string; created?: string; skipped?: string; error?: string }> }) {
  const ctx = await requirePermission("reports.view");
  const t = await getTranslations();
  const locale = await getLocale();
  const sp = await searchParams;
  const canManage = can(ctx.role, "links.manage");
  const [locations, groups] = await Promise.all([
    db.location.findMany({ where: { workspaceId: ctx.workspace.id, managed: true, ...locationFilter(ctx.scope) }, orderBy: { title: "asc" }, select: { id: true, title: true, city: true, groupId: true, timeZone: true } }),
    db.locationGroup.findMany({ where: { workspaceId: ctx.workspace.id }, select: { id: true, name: true } }),
  ]);
  const visibleIds = locations.map((l) => l.id);
  const where: Prisma.TrackedLinkWhereInput = {
    workspaceId: ctx.workspace.id,
    ...(ctx.scope.allLocations ? {} : { locationId: { in: visibleIds } }),
    ...(sp.loc ? { locationId: sp.loc } : {}),
    ...(sp.source ? { source: sp.source } : {}),
    ...(sp.archived ? {} : { archivedAt: null }),
  };
  const since30 = new Date(Date.now() - 30 * 86_400_000);
  const links = await db.trackedLink.findMany({
    where, orderBy: { createdAt: "desc" }, take: 500,
    include: { location: { select: { title: true } }, _count: { select: { clicks: { where: { isBot: false } } } } },
  });
  const recent = await db.linkClick.groupBy({ by: ["linkId"], where: { linkId: { in: links.map((l) => l.id) }, isBot: false, at: { gte: since30 } }, _count: true });
  const recentBy = new Map(recent.map((r) => [r.linkId, r._count]));
  const bySource = new Map<string, number>();
  const byBranch = new Map<string, number>();
  for (const l of links) {
    const n = recentBy.get(l.id) ?? 0;
    bySource.set(l.source, (bySource.get(l.source) ?? 0) + n);
    const b = l.location?.title ?? t("links.noBranch");
    byBranch.set(b, (byBranch.get(b) ?? 0) + n);
  }
  const nf = new Intl.NumberFormat(locale);
  const src = (s: string) => t(`links.source.${s}`);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="h1">{t("links.title")}</h1>
        <p className="text-slate-600">{t("links.intro")}</p>
      </div>
      {sp.created && <p className="rounded-md bg-emerald-50 p-3 text-emerald-800">{t("links.created", { count: Number(sp.created) })}{Number(sp.skipped) > 0 && ` ${t("links.skipped", { count: Number(sp.skipped) })}`}</p>}
      {sp.error && <p className="rounded-md bg-red-50 p-3 text-red-800">{t(`links.error_${sp.error === "sources" ? "sources" : "branches"}`)}</p>}

      {canManage && (
        <details className="card" open={links.length === 0}>
          <summary className="cursor-pointer font-semibold">{t("links.new")}</summary>
          <form action={createLinksAction} className="mt-4 space-y-4">
            <div className="grid gap-4 md:grid-cols-2">
              <div>
                <label className="label" htmlFor="destinationKind">{t("links.destination")}</label>
                <select id="destinationKind" name="destinationKind" className="input" defaultValue="website">
                  {DESTINATION_KINDS.map((k) => <option key={k} value={k}>{t(`links.kind.${k}`)}</option>)}
                </select>
                <p className="muted mt-1 text-xs">{t("links.destinationHelp")}</p>
              </div>
              <div>
                <label className="label" htmlFor="customUrl">{t("links.customUrl")}</label>
                <input id="customUrl" name="customUrl" type="url" placeholder="https://" className="input" />
              </div>
              <div><label className="label" htmlFor="label">{t("links.label")}</label><input id="label" name="label" className="input" placeholder={t("links.labelPlaceholder")} /></div>
              <div><label className="label" htmlFor="campaign">{t("links.campaign")}</label><input id="campaign" name="campaign" className="input" placeholder="ramadan_offer" /></div>
            </div>
            <fieldset>
              <legend className="label">{t("links.sources")}</legend>
              <p className="muted mb-2 text-xs">{t("links.sourcesHelp")}</p>
              <div className="flex flex-wrap gap-2">
                {LINK_SOURCES.map((s) => (
                  <label key={s} className="flex items-center gap-1.5 rounded-lg border border-slate-300 px-3 py-1.5 text-sm">
                    <input type="checkbox" name="sources" value={s} defaultChecked={s === "google_profile"} /> {src(s)}
                  </label>
                ))}
              </div>
            </fieldset>
            <LocationPicker locations={locations} groups={groups} />
            <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="addUtm" defaultChecked /> {t("links.addUtm")}</label>
            <button className="btn-primary">{t("links.create")}</button>
          </form>
        </details>
      )}

      <div className="grid gap-4 md:grid-cols-2">
        <section className="card space-y-3">
          <h2 className="h2">{t("links.bySource30")}</h2>
          <BarList rows={[...bySource.entries()].sort((a, b) => b[1] - a[1]).map(([s, value]) => ({ label: src(s), value }))} />
        </section>
        <section className="card space-y-3">
          <h2 className="h2">{t("links.byBranch30")}</h2>
          <BarList rows={[...byBranch.entries()].sort((a, b) => b[1] - a[1]).map(([label, value]) => ({ label, value }))} />
        </section>
      </div>

      <form className="flex flex-wrap items-end gap-2">
        <select name="loc" defaultValue={sp.loc ?? ""} className="input w-56" aria-label={t("performance.branch")}>
          <option value="">{t("performance.allBranches", { count: locations.length })}</option>
          {locations.map((l) => <option key={l.id} value={l.id}>{l.title}</option>)}
        </select>
        <select name="source" defaultValue={sp.source ?? ""} className="input w-48" aria-label={t("links.sources")}>
          <option value="">{t("links.allSources")}</option>
          {LINK_SOURCES.map((s) => <option key={s} value={s}>{src(s)}</option>)}
        </select>
        <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="archived" value="1" defaultChecked={!!sp.archived} /> {t("links.showArchived")}</label>
        <button className="btn-secondary">{t("performance.apply")}</button>
      </form>

      <div className="card overflow-x-auto p-0">
        <table className="table">
          <thead><tr><th>{t("links.label")}</th><th>{t("performance.branch")}</th><th>{t("links.sourceCol")}</th><th>{t("links.shortLink")}</th><th>{t("links.clicks30")}</th><th>{t("links.clicksAll")}</th></tr></thead>
          <tbody>
            {links.map((l) => (
              <tr key={l.id} className={l.archivedAt ? "opacity-50" : ""}>
                <td><Link href={`/app/links/${l.id}`} className="font-medium text-indigo-700 hover:underline" dir="auto">{l.label}</Link><p className="muted text-xs">{t(`links.kind.${l.destinationKind}`)}{l.postId ? ` · ${t("links.fromPost")}` : ""}</p></td>
                <td>{l.location?.title ?? "–"}</td>
                <td>{src(l.source)}</td>
                <td className="whitespace-nowrap"><code className="text-xs">{shortUrl(l.slug).replace(/^https?:\/\//, "")}</code> <CopyButton text={shortUrl(l.slug)} label={t("links.copy")} done={t("links.copied")} /></td>
                <td className="tabular-nums">{nf.format(recentBy.get(l.id) ?? 0)}</td>
                <td className="tabular-nums">{nf.format(l._count.clicks)}</td>
              </tr>
            ))}
            {!links.length && <tr><td colSpan={6} className="muted">{t("links.none")}</td></tr>}
          </tbody>
        </table>
      </div>
    </div>
  );
}
