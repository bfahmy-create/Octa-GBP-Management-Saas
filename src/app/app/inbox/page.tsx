import Link from "next/link";
import { getTranslations, getLocale } from "next-intl/server";
import { requirePermission } from "@/lib/auth/session";
import { db } from "@/lib/db";
import { locationFilter } from "@/lib/rbac";
import { formatInZone } from "@/lib/time";
import { Stars } from "@/components/Stars";
import { ReplyBox } from "./ReplyBox";

const FILTERS = ["all", "unanswered", "drafts", "negative"] as const;

export default async function InboxPage({ searchParams }: { searchParams: Promise<{ f?: string; loc?: string }> }) {
  const ctx = await requirePermission("reviews.reply");
  const t = await getTranslations();
  const locale = await getLocale();
  const { f = "unanswered", loc } = await searchParams;
  const locations = await db.location.findMany({ where: { workspaceId: ctx.workspace.id, managed: true, ...locationFilter(ctx.scope) }, orderBy: { title: "asc" } });
  const ids = loc ? locations.filter((l) => l.id === loc).map((l) => l.id) : locations.map((l) => l.id);
  const where = {
    workspaceId: ctx.workspace.id,
    locationId: { in: ids },
    ...(f === "unanswered" ? { replyStatus: { in: ["NONE" as const, "FAILED" as const] }, category: { not: "spam" } } : {}),
    ...(f === "drafts" ? { replyStatus: "DRAFT" as const } : {}),
    ...(f === "negative" ? { rating: { lte: 2 } } : {}),
  };
  const items = await db.conversation.findMany({ where, include: { location: true }, orderBy: { receivedAt: "desc" }, take: 100 });
  const label = { all: "filterAll", unanswered: "filterUnanswered", drafts: "filterDrafts", negative: "filterNegative" } as const;

  return (
    <div className="space-y-4">
      <h1 className="h1">{t("inbox.title")}</h1>
      <p className="muted">{t("inbox.channelsNote")}</p>
      <div className="flex flex-wrap items-center gap-2">
        {FILTERS.map((k) => (
          <Link key={k} href={`/app/inbox?f=${k}${loc ? `&loc=${loc}` : ""}`} className={k === f ? "btn-primary" : "btn-secondary"}>{t(`inbox.${label[k]}`)}</Link>
        ))}
        <form className="ms-auto">
          <input type="hidden" name="f" value={f} />
          <select name="loc" defaultValue={loc ?? ""} className="input w-64" aria-label={t("common.location")}>
            <option value="">{t("common.all")} ({locations.length})</option>
            {locations.map((l) => <option key={l.id} value={l.id}>{l.title}</option>)}
          </select>
          <button className="btn-ghost">{t("common.search")}</button>
        </form>
      </div>
      {items.length === 0 && <div className="card muted text-center">{t("inbox.empty")}</div>}
      <ul className="space-y-3">
        {items.map((c) => (
          <li key={c.id} className="card">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div><b>{c.authorName}</b> <Stars rating={c.rating} /></div>
              <div className="flex flex-wrap gap-1">
                {c.category && <span className={`badge ${c.category.startsWith("complaint") ? "bg-red-50 text-red-700" : c.category.startsWith("question") ? "bg-sky-50 text-sky-700" : "bg-emerald-50 text-emerald-700"}`}>{t(`categories.${c.category}`)}</span>}
                {c.language && <span className="badge bg-slate-100 text-slate-600">{c.language.toUpperCase()}</span>}
                {c.replyStatus === "SENT" && <span className="badge bg-emerald-100 text-emerald-800">✓ {t("inbox.replied")}{c.aiGenerated ? " · AI" : ""}</span>}
                {c.replyStatus === "DRAFT" && <span className="badge bg-amber-100 text-amber-800">{t("inbox.draft")}</span>}
              </div>
            </div>
            <p className="muted">{c.location.title} · {formatInZone(c.receivedAt, ctx.user.timeZone, locale)}</p>
            <p dir="auto" className="mt-2">{c.body || <span className="muted">{t("inbox.noText")}</span>}</p>
            {c.replyStatus === "SENT" ? (
              <p dir="auto" className="mt-3 rounded-lg bg-slate-50 p-3 text-sm text-slate-700">↳ {c.replyBody}</p>
            ) : (
              <ReplyBox id={c.id} initial={c.replyBody ?? ""} isDraft={c.replyStatus === "DRAFT"} />
            )}
          </li>
        ))}
      </ul>
    </div>
  );
}
