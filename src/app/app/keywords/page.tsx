import { getTranslations } from "next-intl/server";
import { requirePermission } from "@/lib/auth/session";
import { db } from "@/lib/db";
import { locationFilter } from "@/lib/rbac";
import { addKeyword, removeKeyword } from "@/app/actions/app";
import { KeywordMode } from "./ModeToggle";

export default async function KeywordsPage() {
  const ctx = await requirePermission("keywords.manage");
  const t = await getTranslations();
  const locations = await db.location.findMany({
    where: { workspaceId: ctx.workspace.id, managed: true, ...locationFilter(ctx.scope) },
    include: { keywords: { orderBy: { priority: "desc" } } },
    orderBy: { title: "asc" },
  });
  return (
    <div className="space-y-6">
      <h1 className="h1">{t("keywords.title")}</h1>
      <p className="text-slate-600">{t("keywords.intro")}</p>
      {locations.map((l) => {
        const desc = (l.description ?? "").toLowerCase();
        return (
          <section key={l.id} className="card space-y-3">
            <h2 className="h2">{l.title}</h2>
            <KeywordMode locationId={l.id} mode={l.keywordMode} />
            <div className="flex flex-wrap gap-2">
              {l.keywords.map((k) => (
                <span key={k.id} dir="auto" className={`badge gap-1 py-1 ${desc.includes(k.term.toLowerCase()) ? "bg-emerald-50 text-emerald-800" : "bg-slate-100 text-slate-700"}`} title={desc.includes(k.term.toLowerCase()) ? t("keywords.inDescription") : t("keywords.missing")}>
                  {k.source === "AI" ? "✨ " : ""}{k.term}
                  <form action={removeKeyword.bind(null, k.id)}><button className="ms-1 text-slate-400 hover:text-red-600" aria-label={t("common.delete")}>×</button></form>
                </span>
              ))}
            </div>
            <form action={addKeyword} className="flex max-w-lg gap-2">
              <input type="hidden" name="locationId" value={l.id} />
              <input name="term" dir="auto" className="input" placeholder={t("keywords.placeholder")} />
              <button className="btn-secondary whitespace-nowrap">{t("keywords.add")}</button>
            </form>
          </section>
        );
      })}
    </div>
  );
}
