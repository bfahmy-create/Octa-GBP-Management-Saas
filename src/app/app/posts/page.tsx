import { getTranslations, getLocale } from "next-intl/server";
import { requirePermission } from "@/lib/auth/session";
import { db } from "@/lib/db";
import { locationFilter } from "@/lib/rbac";
import { formatInZone } from "@/lib/time";
import { publishAction } from "@/app/actions/app";
import { LocationPicker } from "./LocationPicker";

const TYPES = ["PHOTO", "UPDATE", "OFFER", "EVENT"] as const;
const PHOTO_CATEGORIES = ["ADDITIONAL", "COVER", "PROFILE", "LOGO", "EXTERIOR", "INTERIOR", "PRODUCT", "AT_WORK", "FOOD_AND_DRINK", "MENU", "COMMON_AREA", "ROOMS", "TEAMS"];
const CTAS = ["", "BOOK", "ORDER", "SHOP", "LEARN_MORE", "SIGN_UP", "CALL"];

export default async function PostsPage() {
  const ctx = await requirePermission("posts.publish");
  const t = await getTranslations();
  const locale = await getLocale();
  const [locations, groups, posts] = await Promise.all([
    db.location.findMany({ where: { workspaceId: ctx.workspace.id, managed: true, ...locationFilter(ctx.scope) }, orderBy: { title: "asc" }, select: { id: true, title: true, city: true, groupId: true, timeZone: true } }),
    db.locationGroup.findMany({ where: { workspaceId: ctx.workspace.id } }),
    db.post.findMany({ where: { workspaceId: ctx.workspace.id }, include: { targets: true }, orderBy: { createdAt: "desc" }, take: 20 }),
  ]);
  const postClicks = await db.linkClick.groupBy({
    by: ["linkId"], where: { isBot: false, link: { postId: { in: posts.map((p) => p.id) } } }, _count: true,
  });
  const linkPost = new Map((await db.trackedLink.findMany({ where: { postId: { in: posts.map((p) => p.id) } }, select: { id: true, postId: true } })).map((l) => [l.id, l.postId!]));
  const clicksByPost = new Map<string, number>();
  for (const c of postClicks) { const p = linkPost.get(c.linkId)!; clicksByPost.set(p, (clicksByPost.get(p) ?? 0) + c._count); }

  return (
    <div className="space-y-6">
      <h1 className="h1">{t("posts.title")}</h1>
      <form action={publishAction} className="card space-y-4">
        <div className="flex flex-wrap gap-3">
          {TYPES.map((ty, i) => (
            <label key={ty} className="flex items-center gap-2 rounded-lg border border-slate-300 px-3 py-2 text-sm">
              <input type="radio" name="type" value={ty} defaultChecked={i === 0} /> {t(`posts.type${ty}`)}
            </label>
          ))}
        </div>
        <div>
          <label className="label" htmlFor="summary">{t("posts.text")}</label>
          <textarea id="summary" name="summary" dir="auto" maxLength={1500} className="input min-h-24" />
        </div>
        <div className="grid gap-3 md:grid-cols-2">
          <div>
            <label className="label" htmlFor="mediaUrls">{t("posts.imageUrls")}</label>
            <textarea id="mediaUrls" name="mediaUrls" className="input min-h-20 font-mono text-xs" placeholder="https://…/photo.jpg" />
          </div>
          <div className="space-y-3">
            <div><label className="label">{t("posts.photoCategory")}</label><select name="photoCategory" className="input">{PHOTO_CATEGORIES.map((c) => <option key={c}>{c}</option>)}</select></div>
            <div className="flex gap-2">
              <div className="w-40"><label className="label">{t("posts.cta")}</label><select name="ctaType" className="input">{CTAS.map((c) => <option key={c} value={c}>{c || "–"}</option>)}</select></div>
              <div className="flex-1"><label className="label">{t("posts.ctaUrl")}</label><input name="ctaUrl" type="url" className="input" /></div>
            </div>
            <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="trackCta" defaultChecked /> {t("posts.trackCta")}</label>
          </div>
        </div>
        <LocationPicker locations={locations} groups={groups} />
        <div className="max-w-sm">
          <label className="label" htmlFor="scheduleLocal">{t("posts.schedule")}</label>
          <input id="scheduleLocal" name="scheduleLocal" type="datetime-local" className="input" />
          <p className="muted mt-1">{t("posts.scheduleHelp")}</p>
        </div>
        <button className="btn-primary">{t("posts.publish")}</button>
      </form>

      <section className="card overflow-x-auto p-0">
        <h2 className="h2 p-4">{t("posts.history")}</h2>
        <table className="table">
          <thead><tr><th>{t("posts.type")}</th><th>{t("posts.text")}</th><th>{t("common.locations")}</th><th>{t("posts.status")}</th><th>{t("posts.clicks")}</th><th /></tr></thead>
          <tbody>
            {posts.map((p) => {
              const ok = p.targets.filter((x) => x.status === "PUBLISHED").length;
              const failed = p.targets.filter((x) => x.status === "FAILED").length;
              const pending = p.targets.length - ok - failed;
              return (
                <tr key={p.id}>
                  <td>{t(`posts.type${p.type}`)}</td>
                  <td dir="auto" className="max-w-xs truncate">{p.summary ?? `${p.mediaUrls.length} 📷`}</td>
                  <td>{p.targets.length}</td>
                  <td><span className="badge bg-slate-100">{p.status}</span> <span className="muted">{t("posts.results", { ok, failed, pending })}</span></td>
                  <td>{linkPost.size && [...linkPost.values()].includes(p.id) ? <a href={`/app/links?source=google_post`} className="text-indigo-700 hover:underline">{clicksByPost.get(p.id) ?? 0}</a> : "–"}</td>
                  <td className="muted">{p.scheduleLocal ?? formatInZone(p.createdAt, ctx.user.timeZone, locale)}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </section>
    </div>
  );
}
