import Link from "next/link";
import { notFound } from "next/navigation";
import { getLocale, getTranslations } from "next-intl/server";
import { requirePermission } from "@/lib/auth/session";
import { db } from "@/lib/db";
import { can, canAccessLocation } from "@/lib/rbac";
import { hourIn, shortUrl, withUtm } from "@/lib/links";
import { archiveLinkAction, updateLinkAction } from "@/app/actions/links";
import { CopyButton } from "@/components/CopyButton";
import { BarList, StackedBars } from "@/components/charts";

const RANGES = [7, 30, 90, 365] as const;

export default async function LinkReport({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ days?: string; saved?: string; error?: string }> }) {
  const ctx = await requirePermission("reports.view");
  const t = await getTranslations();
  const locale = await getLocale();
  const { id } = await params;
  const sp = await searchParams;
  const link = await db.trackedLink.findFirst({ where: { id, workspaceId: ctx.workspace.id }, include: { location: true } });
  if (!link || (link.locationId && !canAccessLocation(ctx.scope, link.locationId))) notFound();
  const days = RANGES.includes(Number(sp.days) as (typeof RANGES)[number]) ? Number(sp.days) : 30;
  const since = new Date(Date.now() - days * 86_400_000);
  const clicks = await db.linkClick.findMany({ where: { linkId: id, at: { gte: since } }, orderBy: { at: "asc" } });
  const human = clicks.filter((c) => !c.isBot);
  const tz = link.location?.timeZone ?? ctx.workspace.timeZone;
  const nf = new Intl.NumberFormat(locale);
  const url = shortUrl(link.slug);
  const canManage = can(ctx.role, "links.manage");

  // Daily series in the branch's time zone.
  const dayKey = (d: Date) => new Intl.DateTimeFormat("en-CA", { timeZone: tz, year: "numeric", month: "2-digit", day: "2-digit" }).format(d);
  const dates: string[] = [];
  for (let i = days - 1; i >= 0; i--) dates.push(dayKey(new Date(Date.now() - i * 86_400_000)));
  const perDay = new Map(dates.map((d) => [d, 0]));
  const perHour = Array.from({ length: 24 }, () => 0);
  const count = (key: (c: (typeof human)[number]) => string | null) => {
    const m = new Map<string, number>();
    for (const c of human) { const k = key(c) ?? t("links.unknown"); m.set(k, (m.get(k) ?? 0) + 1); }
    return [...m.entries()].sort((a, b) => b[1] - a[1]).slice(0, 10).map(([label, value]) => ({ label, value }));
  };
  for (const c of human) {
    const k = dayKey(c.at);
    if (perDay.has(k)) perDay.set(k, perDay.get(k)! + 1);
    perHour[hourIn(c.at, tz)]++;
  }
  const df = new Intl.DateTimeFormat(locale, { month: "short", day: "numeric", timeZone: "UTC" });
  const regionNames = new Intl.DisplayNames([locale], { type: "region" });
  const country = (c: string | null) => { try { return c ? regionNames.of(c) ?? c : null; } catch { return c; } };

  return (
    <div className="max-w-5xl space-y-6">
      <Link href="/app/links" className="muted hover:underline">← {t("links.title")}</Link>
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="h1" dir="auto">{link.label}</h1>
          <p className="muted">{link.location?.title ?? t("links.noBranch")} · {t(`links.source.${link.source}`)} · {t(`links.kind.${link.destinationKind}`)}{link.archivedAt ? ` · ${t("links.archived")}` : ""}</p>
          <p className="mt-2 flex items-center gap-2"><code className="rounded bg-slate-100 px-2 py-1 text-sm">{url}</code><CopyButton text={url} label={t("links.copy")} done={t("links.copied")} /></p>
          <p className="muted mt-1 break-all text-xs">→ {withUtm(link, link.location?.title)}</p>
        </div>
        <div className="flex flex-col items-center gap-2">
          {/* eslint-disable-next-line @next/next/no-img-element -- generated SVG from our own API */}
          <img src={`/api/links/${link.id}/qr`} alt={t("links.qrAlt")} width={150} height={150} className="rounded border border-slate-200 bg-white" />
          <div className="flex gap-2 text-xs">
            <a className="btn-secondary px-2 py-1" href={`/api/links/${link.id}/qr?format=png&download=1`}>PNG</a>
            <a className="btn-secondary px-2 py-1" href={`/api/links/${link.id}/qr?format=svg&download=1`}>SVG</a>
          </div>
        </div>
      </div>
      {sp.saved && <p className="rounded-md bg-emerald-50 p-3 text-emerald-800">{t("common.saved")}</p>}
      {sp.error && <p className="rounded-md bg-red-50 p-3 text-red-800">{t("links.badUrl")}</p>}

      <div className="flex flex-wrap items-center gap-2">
        {RANGES.map((r) => <Link key={r} href={`/app/links/${id}?days=${r}`} className={r === days ? "btn-primary px-3 py-1" : "btn-secondary px-3 py-1"}>{t("performance.lastDays", { days: r })}</Link>)}
      </div>

      <section className="grid gap-4 sm:grid-cols-3">
        <div className="card"><p className="muted">{t("links.clicks")}</p><p className="text-3xl font-bold">{nf.format(human.length)}</p></div>
        <div className="card"><p className="muted">{t("links.mobileShare")}</p><p className="text-3xl font-bold">{human.length ? Math.round((human.filter((c) => c.device !== "desktop").length / human.length) * 100) : 0}%</p></div>
        <div className="card"><p className="muted">{t("links.botsFiltered")}</p><p className="text-3xl font-bold">{nf.format(clicks.length - human.length)}</p></div>
      </section>

      <section className="card">
        <h2 className="h2 mb-2">{t("links.byDay")}</h2>
        <StackedBars title={t("links.byDay")} dates={dates} fmtDate={(d) => df.format(new Date(`${d}T00:00:00Z`))} series={[{ label: t("links.clicks"), values: dates.map((d) => perDay.get(d) ?? 0) }]} />
      </section>

      <section className="card">
        <h2 className="h2 mb-2">{t("links.byHour", { tz })}</h2>
        <StackedBars title={t("links.byHour", { tz })} dates={perHour.map((_, h) => `${String(h).padStart(2, "0")}:00`)} fmtDate={(d) => d} series={[{ label: t("links.clicks"), values: perHour }]} />
      </section>

      <div className="grid gap-4 md:grid-cols-2">
        <section className="card space-y-3"><h2 className="h2">{t("links.byCity")}</h2><BarList rows={count((c) => (c.city ? `${c.city}${c.country ? `, ${c.country}` : ""}` : null))} /></section>
        <section className="card space-y-3"><h2 className="h2">{t("links.byCountry")}</h2><BarList rows={count((c) => country(c.country))} /></section>
        <section className="card space-y-3"><h2 className="h2">{t("links.byDevice")}</h2><BarList rows={count((c) => t(`links.device.${c.device}`))} /></section>
        <section className="card space-y-3"><h2 className="h2">{t("links.byOs")}</h2><BarList rows={count((c) => c.os)} /></section>
        <section className="card space-y-3"><h2 className="h2">{t("links.byBrowser")}</h2><BarList rows={count((c) => c.browser)} /></section>
        <section className="card space-y-3"><h2 className="h2">{t("links.byReferrer")}</h2><BarList rows={count((c) => c.referrer ?? t("links.direct"))} /></section>
      </div>
      <p className="muted text-xs">{t("links.privacyNote")}</p>

      {canManage && (
        <section className="card space-y-3">
          <h2 className="h2">{t("links.edit")}</h2>
          <form action={updateLinkAction.bind(null, link.id)} className="grid gap-3 md:grid-cols-2">
            <div><label className="label" htmlFor="label">{t("links.label")}</label><input id="label" name="label" defaultValue={link.label} className="input" /></div>
            <div><label className="label" htmlFor="campaign">{t("links.campaign")}</label><input id="campaign" name="campaign" defaultValue={link.campaign ?? ""} className="input" /></div>
            <div className="md:col-span-2"><label className="label" htmlFor="destinationUrl">{t("links.destinationUrl")}</label><input id="destinationUrl" name="destinationUrl" type="url" defaultValue={link.destinationUrl} className="input" /><p className="muted mt-1 text-xs">{t("links.destinationChangeHelp")}</p></div>
            <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="addUtm" defaultChecked={link.addUtm} /> {t("links.addUtm")}</label>
            <div className="flex gap-2 md:col-span-2">
              <button className="btn-primary">{t("common.save")}</button>
              <button formAction={archiveLinkAction.bind(null, link.id, !link.archivedAt)} className="btn-ghost">{link.archivedAt ? t("links.unarchive") : t("links.archive")}</button>
            </div>
          </form>
        </section>
      )}
    </div>
  );
}
