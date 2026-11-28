import Link from "next/link";
import { getLocale, getTranslations } from "next-intl/server";
import { requirePermission } from "@/lib/auth/session";
import { db } from "@/lib/db";
import { locationFilter } from "@/lib/rbac";
import { METRIC_GROUPS, performanceReport, searchTermsReport, sumOf, type Totals } from "@/lib/services/insights";
import type { DailyMetric } from "@/lib/google/client";
import { Lines, StackedBars } from "@/components/charts";

const RANGES = [7, 30, 90, 180, 365] as const;
const ACTION_TILES: { metric: DailyMetric; key: string; always?: boolean }[] = [
  { metric: "CALL_CLICKS", key: "calls", always: true },
  { metric: "BUSINESS_DIRECTION_REQUESTS", key: "directions", always: true },
  { metric: "WEBSITE_CLICKS", key: "website", always: true },
  { metric: "BUSINESS_BOOKINGS", key: "bookings" },
  { metric: "BUSINESS_CONVERSATIONS", key: "conversations" },
  { metric: "BUSINESS_FOOD_ORDERS", key: "foodOrders" },
  { metric: "BUSINESS_FOOD_MENU_CLICKS", key: "menuClicks" },
];

function Change({ now, before }: { now: number; before: number }) {
  if (!before) return null;
  const pct = Math.round(((now - before) / before) * 100);
  const up = pct >= 0;
  return <span className={`text-xs font-medium ${up ? "text-emerald-700" : "text-red-700"}`}>{up ? "▲" : "▼"} {Math.abs(pct)}%</span>;
}

export default async function PerformancePage({ searchParams }: { searchParams: Promise<{ loc?: string; days?: string; month?: string }> }) {
  const ctx = await requirePermission("reports.view");
  const t = await getTranslations("performance");
  const locale = await getLocale();
  const sp = await searchParams;
  const days = RANGES.includes(Number(sp.days) as (typeof RANGES)[number]) ? Number(sp.days) : 30;
  const locations = await db.location.findMany({
    where: { workspaceId: ctx.workspace.id, managed: true, ...locationFilter(ctx.scope) },
    orderBy: { title: "asc" }, select: { id: true, title: true },
  });
  const selected = sp.loc && locations.some((l) => l.id === sp.loc) ? [sp.loc] : locations.map((l) => l.id);
  const [report, terms] = await Promise.all([performanceReport(selected, days), searchTermsReport(selected)]);
  const nf = new Intl.NumberFormat(locale);
  const df = new Intl.DateTimeFormat(locale, { month: "short", day: "numeric", timeZone: "UTC" });
  const fmtDate = (d: string) => df.format(new Date(`${d}T00:00:00Z`));
  const T = report.totals;
  const P = report.previous;
  const views = sumOf(T, METRIC_GROUPS.views);
  const mobilePct = views ? Math.round((sumOf(T, METRIC_GROUPS.mobile) / views) * 100) : 0;
  const actions = sumOf(T, METRIC_GROUPS.actions);
  const dates = report.daily.map((d) => d.date);
  const col = (metrics: readonly DailyMetric[]) => report.daily.map((d) => sumOf(d.totals, metrics));
  const tiles = ACTION_TILES.filter((a) => a.always || T[a.metric] || P[a.metric]);
  const qs = (extra: Record<string, string>) => new URLSearchParams({ ...(sp.loc ? { loc: sp.loc } : {}), days: String(days), ...extra }).toString();

  if (!report.lastDataDate) {
    return (
      <div className="space-y-4">
        <h1 className="h1">{t("title")}</h1>
        <p className="card text-slate-600">{t("noData")}</p>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="h1">{t("title")}</h1>
          <p className="muted">{t("range", { start: fmtDate(report.start), end: fmtDate(report.end) })} · {t("dataNote")}</p>
        </div>
        <form className="flex flex-wrap items-end gap-2">
          <select name="loc" defaultValue={sp.loc ?? ""} className="input w-56" aria-label={t("branch")}>
            <option value="">{t("allBranches", { count: locations.length })}</option>
            {locations.map((l) => <option key={l.id} value={l.id}>{l.title}</option>)}
          </select>
          <select name="days" defaultValue={String(days)} className="input w-36" aria-label={t("period")}>
            {RANGES.map((r) => <option key={r} value={r}>{t("lastDays", { days: r })}</option>)}
          </select>
          <button className="btn-secondary">{t("apply")}</button>
          <a href={`/api/export/performance?${qs({})}`} className="btn-ghost">{t("exportCsv")}</a>
        </form>
      </div>

      <section className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="card">
          <p className="muted">{t("views")}</p>
          <p className="mt-1 text-3xl font-bold">{nf.format(views)} <Change now={views} before={sumOf(P, METRIC_GROUPS.views)} /></p>
          <p className="muted text-xs">{t("viewsHelp")}</p>
        </div>
        <div className="card">
          <p className="muted">{t("searchVsMaps")}</p>
          <p className="mt-1 text-lg font-semibold">{t("search")} {nf.format(sumOf(T, METRIC_GROUPS.search))} · {t("maps")} {nf.format(sumOf(T, METRIC_GROUPS.maps))}</p>
          <p className="muted text-xs">{t("deviceSplit", { mobile: mobilePct, desktop: 100 - mobilePct })}</p>
        </div>
        <div className="card">
          <p className="muted">{t("actions")}</p>
          <p className="mt-1 text-3xl font-bold">{nf.format(actions)} <Change now={actions} before={sumOf(P, METRIC_GROUPS.actions)} /></p>
          <p className="muted text-xs">{t("actionRate", { rate: views ? ((actions / views) * 100).toFixed(1) : "0" })}</p>
        </div>
        {tiles.map((a) => (
          <div key={a.metric} className="card">
            <p className="muted">{t(`metric.${a.key}`)}</p>
            <p className="mt-1 text-2xl font-bold">{nf.format(T[a.metric])} <Change now={T[a.metric]} before={P[a.metric]} /></p>
          </div>
        ))}
      </section>

      <section className="card">
        <h2 className="h2 mb-2">{t("viewsChart")}</h2>
        <StackedBars title={t("viewsChart")} dates={dates} fmtDate={fmtDate} series={[
          { label: t("search"), values: col(METRIC_GROUPS.search) },
          { label: t("maps"), values: col(METRIC_GROUPS.maps) },
        ]} />
      </section>

      <section className="card">
        <h2 className="h2 mb-2">{t("actionsChart")}</h2>
        <Lines title={t("actionsChart")} dates={dates} fmtDate={fmtDate} series={[
          { label: t("metric.calls"), values: col(["CALL_CLICKS"]) },
          { label: t("metric.directions"), values: col(["BUSINESS_DIRECTION_REQUESTS"]) },
          { label: t("metric.website"), values: col(["WEBSITE_CLICKS"]) },
        ]} />
      </section>

      {selected.length > 1 && (
        <section className="card overflow-x-auto p-0">
          <h2 className="h2 p-5 pb-0">{t("byBranch")}</h2>
          <table className="table">
            <thead><tr><th>{t("branch")}</th><th>{t("views")}</th><th>{t("search")}</th><th>{t("maps")}</th><th>{t("metric.calls")}</th><th>{t("metric.directions")}</th><th>{t("metric.website")}</th><th>{t("per100")}</th></tr></thead>
            <tbody>
              {locations.filter((l) => report.byLocation.has(l.id)).map((l) => {
                const x = report.byLocation.get(l.id) as Totals;
                const v = sumOf(x, METRIC_GROUPS.views);
                return (
                  <tr key={l.id}>
                    <td><Link href={`/app/performance?loc=${l.id}&days=${days}`} className="text-indigo-700 hover:underline">{l.title}</Link></td>
                    <td>{nf.format(v)}</td><td>{nf.format(sumOf(x, METRIC_GROUPS.search))}</td><td>{nf.format(sumOf(x, METRIC_GROUPS.maps))}</td>
                    <td>{nf.format(x.CALL_CLICKS)}</td><td>{nf.format(x.BUSINESS_DIRECTION_REQUESTS)}</td><td>{nf.format(x.WEBSITE_CLICKS)}</td>
                    <td>{v ? ((sumOf(x, METRIC_GROUPS.actions) / v) * 100).toFixed(1) : "–"}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </section>
      )}

      <section className="card space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="h2">{t("searchTerms", { month: terms.month ?? "" })}</h2>
          <Link href="/app/keywords" className="text-sm text-indigo-700 hover:underline">{t("toKeywords")}</Link>
        </div>
        <p className="muted text-sm">{t("searchTermsHelp")}</p>
        <table className="table">
          <thead><tr><th>{t("term")}</th><th>{t("people")}</th><th>{t("vsLastMonth")}</th></tr></thead>
          <tbody>
            {terms.rows.slice(0, 15).map((r) => (
              <tr key={r.keyword}>
                <td dir="auto">{r.keyword}</td>
                <td>{r.impressions !== null ? nf.format(r.impressions) : t("fewerThan", { n: r.threshold ?? 15 })}</td>
                <td>{r.impressions !== null && r.previous ? <Change now={r.impressions} before={r.previous} /> : "–"}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>
    </div>
  );
}
