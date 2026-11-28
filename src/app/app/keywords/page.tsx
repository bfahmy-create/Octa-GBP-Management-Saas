import { getTranslations } from "next-intl/server";
import { requirePermission } from "@/lib/auth/session";
import { db } from "@/lib/db";
import { locationFilter } from "@/lib/rbac";
import { addKeyword, addSearchTermKeyword, removeKeyword } from "@/app/actions/app";
import { KeywordMode } from "./ModeToggle";

export default async function KeywordsPage() {
  const ctx = await requirePermission("keywords.manage");
  const t = await getTranslations();
  const locations = await db.location.findMany({
    where: { workspaceId: ctx.workspace.id, managed: true, ...locationFilter(ctx.scope) },
    include: { keywords: { orderBy: { priority: "desc" } } },
    orderBy: { title: "asc" },
  });
  // Latest month of real Google search terms per branch (Performance API).
  const terms = await db.searchKeywordMonthly.findMany({
    where: { locationId: { in: locations.map((l) => l.id) } },
    orderBy: [{ month: "desc" }, { impressions: { sort: "desc", nulls: "last" } }],
  });
  const latestTerms = new Map<string, { month: string; keyword: string; impressions: number | null; threshold: number | null }[]>();
  for (const r of terms) {
    const list = latestTerms.get(r.locationId) ?? [];
    if (list.length && list[0].month !== r.month) continue;
    list.push(r);
    latestTerms.set(r.locationId, list);
  }
  const searched = (locationId: string, term: string) => {
    const hit = latestTerms.get(locationId)?.find((g) => g.keyword.toLowerCase() === term.toLowerCase());
    return hit ? (hit.impressions ?? `<${hit.threshold}`) : null;
  };
  return (
    <div className="space-y-6">
      <h1 className="h1">{t("keywords.title")}</h1>
      <p className="text-slate-600">{t("keywords.intro")}</p>
      {locations.map((l) => {
        const desc = (l.description ?? "").toLowerCase();
        return (
          <section key={l.id} className="card space-y-3">
            <h2 className="h2">{l.title}</h2>
            <KeywordMode locationId={l.id} mode={l.keywordMode === "MANUAL" ? "MANUAL" : "AI"} />
            <div className="flex flex-wrap gap-2">
              {l.keywords.map((k) => (
                <span key={k.id} dir="auto" className={`badge gap-1 py-1 ${desc.includes(k.term.toLowerCase()) ? "bg-emerald-50 text-emerald-800" : "bg-slate-100 text-slate-700"}`} title={desc.includes(k.term.toLowerCase()) ? t("keywords.inDescription") : t("keywords.missing")}>
                  {k.source === "AI" ? "✨ " : k.source === "GOOGLE_SEARCH" ? "🔎 " : ""}{k.term}
                  {searched(l.id, k.term) !== null && <span className="text-xs text-indigo-700" title={t("keywords.searchedTitle")}>· {searched(l.id, k.term)}</span>}
                  <form action={removeKeyword.bind(null, k.id)}><button className="ms-1 text-slate-400 hover:text-red-600" aria-label={t("common.delete")}>×</button></form>
                </span>
              ))}
            </div>
            <form action={addKeyword} className="flex max-w-lg gap-2">
              <input type="hidden" name="locationId" value={l.id} />
              <input name="term" dir="auto" className="input" placeholder={t("keywords.placeholder")} />
              <button className="btn-secondary whitespace-nowrap">{t("keywords.add")}</button>
            </form>
            {(latestTerms.get(l.id)?.length ?? 0) > 0 && (
              <div className="rounded-lg bg-slate-50 p-3">
                <p className="text-sm font-medium">{t("keywords.googleSearched", { month: latestTerms.get(l.id)![0].month })}</p>
                <p className="muted text-xs">{t("keywords.googleSearchedHelp")}</p>
                <div className="mt-2 flex flex-wrap gap-2">
                  {latestTerms.get(l.id)!.slice(0, 12).map((g) => {
                    const have = l.keywords.some((k) => k.term.toLowerCase() === g.keyword.toLowerCase());
                    return (
                      <form key={g.keyword} action={addSearchTermKeyword.bind(null, l.id, g.keyword)}>
                        <button disabled={have} dir="auto" className={`badge gap-1 py-1 ${have ? "bg-emerald-50 text-emerald-800" : "bg-white text-slate-700 ring-1 ring-slate-200 hover:ring-indigo-400"}`} title={have ? t("keywords.alreadyAdded") : t("keywords.addThis")}>
                          {have ? "✓" : "+"} {g.keyword} <span className="text-slate-400">{g.impressions ?? `<${g.threshold}`}</span>
                        </button>
                      </form>
                    );
                  })}
                </div>
              </div>
            )}
          </section>
        );
      })}
    </div>
  );
}
