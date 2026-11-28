import { getTranslations } from "next-intl/server";
import { requireCtx } from "@/lib/auth/session";
import { db } from "@/lib/db";
import { locationFilter } from "@/lib/rbac";
import { scoreProfile, type Pillar } from "@/lib/score";

const PILLARS: Pillar[] = ["completeness", "relevance", "reputation", "activity"];

function color(score: number) {
  return score >= 80 ? "text-emerald-600" : score >= 60 ? "text-amber-600" : "text-red-600";
}

export default async function ScorePage() {
  const ctx = await requireCtx();
  const t = await getTranslations();
  const locations = await db.location.findMany({ where: { workspaceId: ctx.workspace.id, managed: true, ...locationFilter(ctx.scope) }, include: { keywords: true }, orderBy: { title: "asc" } });
  const rows = locations.map((l) => ({ l, s: scoreProfile({ ...l, keywords: l.keywords.map((k) => k.term) }) })).sort((a, b) => a.s.score - b.s.score);

  return (
    <div className="space-y-6">
      <h1 className="h1">{t("score.title")}</h1>
      <p className="text-slate-600">{t("score.intro")}</p>
      {rows.map(({ l, s }) => (
        <section key={l.id} className="card">
          <div className="flex flex-wrap items-center gap-6">
            <div className={`text-5xl font-bold ${color(s.score)}`}>{s.score}</div>
            <div className="min-w-0 flex-1">
              <h2 className="h2">{l.title}</h2>
              <div className="mt-2 grid grid-cols-2 gap-3 md:grid-cols-4">
                {PILLARS.map((p) => (
                  <div key={p}>
                    <div className="flex justify-between text-xs text-slate-500"><span>{t(`score.pillar_${p}`)}</span><span>{s.pillars[p].points}/{s.pillars[p].max}</span></div>
                    <div className="mt-1 h-2 rounded bg-slate-100"><div className="h-2 rounded bg-indigo-500" style={{ width: `${(s.pillars[p].points / s.pillars[p].max) * 100}%` }} /></div>
                  </div>
                ))}
              </div>
            </div>
          </div>
          {s.tasks.length > 0 && (
            <details className="mt-4" open={s.score < 60}>
              <summary className="cursor-pointer text-sm font-medium">{t("score.tasks")} ({s.tasks.length})</summary>
              <ol className="mt-2 space-y-2">
                {s.tasks.map((task) => (
                  <li key={task.id} className="flex items-start gap-2 text-sm">
                    <span className="badge whitespace-nowrap bg-indigo-50 text-indigo-700">{t("score.points", { points: task.max - task.points })}</span>
                    <span className="flex-1">{t(`score.task.${task.taskKey!.split(".").at(-1)}`, task.taskParams ?? {})}</span>
                    <span className="muted whitespace-nowrap text-xs">{t(`score.impact_${task.impact}`)}</span>
                  </li>
                ))}
              </ol>
            </details>
          )}
        </section>
      ))}
    </div>
  );
}
