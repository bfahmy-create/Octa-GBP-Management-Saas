// Google Business Profile Performance API: daily metrics and monthly search terms per branch.
// Google only provides daily totals (no hourly data), usually 2-3 days behind, kept for about 18 months.

import { db } from "@/lib/db";
import { DAILY_METRICS, type DailyMetric, type GbpClient } from "@/lib/google/client";

const DAY = 86_400_000;
const isoDay = (t: number) => new Date(t).toISOString().slice(0, 10);

/** First pull fetches ~18 months; later pulls refresh the last 10 days (Google revises recent days). */
export async function syncInsights(locationId: string, client: GbpClient, googleLocationName: string) {
  const location = await db.location.findUniqueOrThrow({ where: { id: locationId } });
  const end = Date.now() - DAY; // yesterday
  const start = location.metricsSyncedAt ? end - 10 * DAY : end - 540 * DAY;

  // The API accepts long ranges, but we fetch in 90-day chunks to keep responses small.
  for (let from = start; from <= end; from += 90 * DAY) {
    const to = Math.min(end, from + 89 * DAY);
    const values = await client.fetchDailyMetrics(googleLocationName, isoDay(from), isoDay(to));
    await saveDailyMetrics(locationId, values);
  }

  // Search terms: refresh last month, back-fill up to 6 earlier months once.
  const months: { year: number; month: number }[] = [];
  const now = new Date();
  for (let i = 1; i <= (location.metricsSyncedAt ? 2 : 6); i++) {
    const d = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - i, 1));
    months.push({ year: d.getUTCFullYear(), month: d.getUTCMonth() + 1 });
  }
  for (const m of months) {
    const tag = `${m.year}-${String(m.month).padStart(2, "0")}`;
    const terms = await client.fetchSearchKeywords(googleLocationName, m.year, m.month);
    await db.$transaction([
      db.searchKeywordMonthly.deleteMany({ where: { locationId, month: tag } }),
      db.searchKeywordMonthly.createMany({
        data: terms.map((t) => ({ locationId, month: tag, keyword: t.keyword.slice(0, 300), impressions: t.impressions ?? null, threshold: t.threshold ?? null })),
        skipDuplicates: true,
      }),
    ]);
  }
  await db.location.update({ where: { id: locationId }, data: { metricsSyncedAt: new Date() } });
}

async function saveDailyMetrics(locationId: string, values: { date: string; metric: string; value: number }[]) {
  if (!values.length) return;
  const dates = [...new Set(values.map((v) => v.date))].map((d) => new Date(`${d}T00:00:00Z`));
  await db.$transaction([
    db.locationDailyMetric.deleteMany({ where: { locationId, date: { in: dates } } }),
    db.locationDailyMetric.createMany({
      data: values.map((v) => ({ locationId, date: new Date(`${v.date}T00:00:00Z`), metric: v.metric, value: v.value })),
      skipDuplicates: true,
    }),
  ]);
}

// --- Reading ---------------------------------------------------------------------------

export const METRIC_GROUPS = {
  views: ["BUSINESS_IMPRESSIONS_MOBILE_SEARCH", "BUSINESS_IMPRESSIONS_DESKTOP_SEARCH", "BUSINESS_IMPRESSIONS_MOBILE_MAPS", "BUSINESS_IMPRESSIONS_DESKTOP_MAPS"],
  search: ["BUSINESS_IMPRESSIONS_MOBILE_SEARCH", "BUSINESS_IMPRESSIONS_DESKTOP_SEARCH"],
  maps: ["BUSINESS_IMPRESSIONS_MOBILE_MAPS", "BUSINESS_IMPRESSIONS_DESKTOP_MAPS"],
  mobile: ["BUSINESS_IMPRESSIONS_MOBILE_SEARCH", "BUSINESS_IMPRESSIONS_MOBILE_MAPS"],
  desktop: ["BUSINESS_IMPRESSIONS_DESKTOP_SEARCH", "BUSINESS_IMPRESSIONS_DESKTOP_MAPS"],
  actions: ["CALL_CLICKS", "BUSINESS_DIRECTION_REQUESTS", "WEBSITE_CLICKS", "BUSINESS_CONVERSATIONS", "BUSINESS_BOOKINGS", "BUSINESS_FOOD_ORDERS", "BUSINESS_FOOD_MENU_CLICKS"],
} satisfies Record<string, DailyMetric[]>;

export type Totals = Record<DailyMetric, number>;
const emptyTotals = (): Totals => Object.fromEntries(DAILY_METRICS.map((m) => [m, 0])) as Totals;
export const sumOf = (t: Totals, metrics: readonly DailyMetric[]) => metrics.reduce((s, m) => s + (t[m] ?? 0), 0);

export interface PerformanceReport {
  start: string;
  end: string;
  totals: Totals;
  previous: Totals;
  daily: { date: string; totals: Totals }[];
  byLocation: Map<string, Totals>;
  lastDataDate: string | null;
}

/** Totals for [start, end] plus the same-length period before it, for the change arrows. */
export async function performanceReport(locationIds: string[], days: number): Promise<PerformanceReport> {
  const latest = await db.locationDailyMetric.findFirst({ where: { locationId: { in: locationIds } }, orderBy: { date: "desc" }, select: { date: true } });
  const endT = latest ? latest.date.getTime() : Date.now() - DAY;
  const startT = endT - (days - 1) * DAY;
  const prevStartT = startT - days * DAY;
  const rows = await db.locationDailyMetric.findMany({
    where: { locationId: { in: locationIds }, date: { gte: new Date(prevStartT), lte: new Date(endT) } },
    select: { locationId: true, date: true, metric: true, value: true },
  });
  const totals = emptyTotals();
  const previous = emptyTotals();
  const daily = new Map<string, Totals>();
  for (let t = startT; t <= endT; t += DAY) daily.set(isoDay(t), emptyTotals());
  const byLocation = new Map<string, Totals>();
  for (const r of rows) {
    const t = r.date.getTime();
    const m = r.metric as DailyMetric;
    if (t < startT) {
      previous[m] += r.value;
      continue;
    }
    totals[m] += r.value;
    daily.get(isoDay(t))![m] += r.value;
    if (!byLocation.has(r.locationId)) byLocation.set(r.locationId, emptyTotals());
    byLocation.get(r.locationId)![m] += r.value;
  }
  return {
    start: isoDay(startT), end: isoDay(endT), totals, previous,
    daily: [...daily.entries()].map(([date, t]) => ({ date, totals: t })),
    byLocation, lastDataDate: latest ? isoDay(latest.date.getTime()) : null,
  };
}

export interface SearchTermRow {
  keyword: string;
  impressions: number | null;
  threshold: number | null;
  previous: number | null;
  locations: number;
}

/** Search terms for a month across the chosen branches, merged by term, with last month's figure. */
export async function searchTermsReport(locationIds: string[], month?: string) {
  const months = (await db.searchKeywordMonthly.findMany({
    where: { locationId: { in: locationIds } }, distinct: ["month"], select: { month: true }, orderBy: { month: "desc" },
  })).map((m) => m.month);
  const current = month && months.includes(month) ? month : months[0];
  if (!current) return { months, month: null as string | null, rows: [] as SearchTermRow[] };
  const prevMonth = months[months.indexOf(current) + 1];
  const rows = await db.searchKeywordMonthly.findMany({ where: { locationId: { in: locationIds }, month: { in: [current, prevMonth].filter(Boolean) as string[] } } });
  const merged = new Map<string, SearchTermRow>();
  for (const r of rows) {
    const key = r.keyword.toLowerCase();
    if (!merged.has(key)) merged.set(key, { keyword: r.keyword, impressions: null, threshold: null, previous: null, locations: 0 });
    const m = merged.get(key)!;
    if (r.month === current) {
      m.locations++;
      if (r.impressions !== null) m.impressions = (m.impressions ?? 0) + r.impressions;
      else m.threshold = Math.max(m.threshold ?? 0, r.threshold ?? 0);
    } else if (r.impressions !== null) {
      m.previous = (m.previous ?? 0) + r.impressions;
    }
  }
  const list = [...merged.values()].filter((r) => r.locations > 0).sort((a, b) => (b.impressions ?? 0) - (a.impressions ?? 0));
  return { months, month: current, rows: list };
}
