import Link from "next/link";
import { getTranslations, getLocale } from "next-intl/server";
import { requireCtx } from "@/lib/auth/session";
import { db } from "@/lib/db";
import { locationFilter } from "@/lib/rbac";
import { scoreProfile } from "@/lib/score";
import { formatInZone } from "@/lib/time";
import { SyncButton } from "@/components/SyncButton";
import { Stars } from "@/components/Stars";

export default async function Dashboard() {
  const ctx = await requireCtx();
  const t = await getTranslations();
  const locale = await getLocale();
  const locations = await db.location.findMany({
    where: { workspaceId: ctx.workspace.id, managed: true, ...locationFilter(ctx.scope) },
    include: { keywords: true, guardianEvents: { where: { resolvedAt: null } } },
  });
  const ids = locations.map((l) => l.id);
  const [awaiting, recent] = await Promise.all([
    db.conversation.count({ where: { workspaceId: ctx.workspace.id, locationId: { in: ids }, replyStatus: { in: ["NONE", "DRAFT"] } } }),
    db.conversation.findMany({ where: { workspaceId: ctx.workspace.id, locationId: { in: ids } }, include: { location: true }, orderBy: { receivedAt: "desc" }, take: 6 }),
  ]);

  if (!locations.length) {
    return (
      <div className="card text-center">
        <h1 className="h1">{t("dashboard.title")}</h1>
        <p className="muted my-4">{t("dashboard.noLocations")}</p>
        <Link href="/app/locations" className="btn-primary">{t("locations.connectGoogle")}</Link>
      </div>
    );
  }

  const scores = locations.map((l) => ({ l, s: scoreProfile({ ...l, keywords: l.keywords.map((k) => k.term) }) }));
  const totalReviews = locations.reduce((s, l) => s + l.reviewCount, 0);
  const avgRating = locations.filter((l) => l.averageRating).reduce((s, l) => s + (l.averageRating ?? 0) * l.reviewCount, 0) / Math.max(1, totalReviews);
  const replyRate = locations.reduce((s, l) => s + (l.replyRate ?? 0) * l.reviewCount, 0) / Math.max(1, totalReviews);
  const avgScore = Math.round(scores.reduce((s, x) => s + x.s.score, 0) / scores.length);
  const alerts = locations.reduce((s, l) => s + l.guardianEvents.length, 0);
  const topTasks = scores
    .flatMap(({ l, s }) => s.tasks.slice(0, 2).map((task) => ({ l, task })))
    .sort((a, b) => b.task.max - b.task.points - (a.task.max - a.task.points))
    .slice(0, 6);

  const kpis = [
    [t("dashboard.avgRating"), avgRating ? avgRating.toFixed(2) : "–"],
    [t("dashboard.reviews"), totalReviews],
    [t("dashboard.awaiting"), awaiting],
    [t("dashboard.replyRate"), `${Math.round(replyRate * 100)}%`],
    [t("dashboard.avgScore"), avgScore],
    [t("dashboard.alerts"), alerts],
  ];

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <h1 className="h1">{t("dashboard.title")}</h1>
        <SyncButton />
      </div>
      <div className="grid grid-cols-2 gap-4 md:grid-cols-6">
        {kpis.map(([label, value]) => (
          <div key={String(label)} className="card p-4">
            <p className="muted">{label}</p>
            <p className="mt-1 text-2xl font-semibold">{value}</p>
          </div>
        ))}
      </div>
      <div className="grid gap-6 md:grid-cols-2">
        <section className="card">
          <h2 className="h2 mb-3">{t("dashboard.recentReviews")}</h2>
          <ul className="divide-y divide-slate-100">
            {recent.map((c) => (
              <li key={c.id} className="py-3">
                <div className="flex justify-between gap-2 text-sm"><b>{c.authorName}</b><Stars rating={c.rating} /></div>
                <p className="muted">{c.location.title} · {formatInZone(c.receivedAt, ctx.user.timeZone, locale)}</p>
                <p className="mt-1 line-clamp-2 text-sm">{c.body || t("inbox.noText")}</p>
              </li>
            ))}
          </ul>
          <Link href="/app/inbox" className="btn-secondary mt-3">{t("nav.inbox")}</Link>
        </section>
        <section className="card">
          <h2 className="h2 mb-3">{t("dashboard.topTasks")}</h2>
          <ul className="space-y-3">
            {topTasks.map(({ l, task }) => (
              <li key={l.id + task.id} className="text-sm">
                <span className="badge me-2 bg-indigo-50 text-indigo-700">{t("score.points", { points: task.max - task.points })}</span>
                {t(`score.task.${task.taskKey!.split(".").at(-1)}`, task.taskParams ?? {})}
                <span className="muted block">{l.title}</span>
              </li>
            ))}
          </ul>
          <Link href="/app/score" className="btn-secondary mt-3">{t("nav.score")}</Link>
        </section>
      </div>
    </div>
  );
}
