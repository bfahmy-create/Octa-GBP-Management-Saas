import { getTranslations, getLocale } from "next-intl/server";
import { requireCtx } from "@/lib/auth/session";
import { db } from "@/lib/db";
import { can } from "@/lib/rbac";
import { formatInZone } from "@/lib/time";
import { MEDIA_CATEGORIES } from "@/lib/google/types";
import { uploadPhotosAction, setPhotoCategoryAction, deletePhotoAction, refreshPhotosAction } from "@/app/actions/profile-extra";
import { Flash } from "@/components/Flash";
import { PhotoInput } from "@/components/profile/PhotoInput";

export default async function PhotosPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ saved?: string; updated?: string; deleted?: string; error?: string }> }) {
  const ctx = await requireCtx();
  const t = await getTranslations();
  const locale = await getLocale();
  const { id } = await params;
  const sp = await searchParams;
  const loc = await db.location.findFirstOrThrow({ where: { id, workspaceId: ctx.workspace.id } });
  const canEdit = can(ctx.role, "posts.publish");
  const media = await db.locationMedia.findMany({ where: { locationId: id }, orderBy: [{ takenAt: "desc" }, { createdAt: "desc" }] });
  const owner = media.filter((m) => m.source === "OWNER");
  const customer = media.filter((m) => m.source === "CUSTOMER");
  const has = (c: string) => owner.some((m) => m.category === c);
  const missing = ["COVER", "LOGO", "EXTERIOR", "INTERIOR"].filter((c) => !has(c));
  const errKey = sp.error && ["nofile", "file"].includes(sp.error) ? `photos.error_${sp.error}` : "profile.error_google";
  const ok = sp.saved ? t("photos.uploaded", { count: Number(sp.saved) || 1 }) : sp.updated ? t("photos.updated") : sp.deleted ? t("photos.deleted") : null;

  return (
    <div className="space-y-6">
      <Flash ok={ok} error={sp.error ? t(errKey) : null} />
      {missing.length > 0 && (
        <p className="rounded-md bg-amber-50 p-3 text-sm text-amber-800">{t("photos.missing", { list: missing.map((c) => t(`photos.cat.${c}`)).join(", ") })}</p>
      )}

      {canEdit && (
        <form action={uploadPhotosAction.bind(null, loc.id)} className="card space-y-4">
          <h2 className="h2">{t("photos.add")}</h2>
          <div className="grid gap-4 md:grid-cols-2">
            <PhotoInput label={t("photos.files")} tooBig={t("photos.tooBig")} working={t("photos.preparing")} />
            <div>
              <label className="label" htmlFor="category">{t("photos.category")}</label>
              <select id="category" name="category" defaultValue={missing[0] ?? "ADDITIONAL"} className="input">
                {MEDIA_CATEGORIES.map((c) => <option key={c} value={c}>{t(`photos.cat.${c}`)}</option>)}
              </select>
            </div>
            <div>
              <label className="label" htmlFor="urls">{t("photos.urls")}</label>
              <textarea id="urls" name="urls" dir="ltr" className="input min-h-16 font-mono text-xs" placeholder="https://…/photo.jpg" />
            </div>
            <div>
              <label className="label" htmlFor="pdesc">{t("photos.description")}</label>
              <input id="pdesc" name="description" dir="auto" maxLength={300} className="input" />
            </div>
          </div>
          <p className="muted text-xs">{t("photos.rules")}</p>
          <button className="btn-primary">{t("photos.upload")}</button>
        </form>
      )}

      <section className="card space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="h2">{t("photos.yours", { count: owner.length })}</h2>
          <form action={refreshPhotosAction.bind(null, loc.id)}><button className="btn-ghost text-sm">{t("photos.refresh")}</button></form>
        </div>
        {owner.length === 0 && <p className="muted text-sm">{t("photos.noneYet")}</p>}
        <ul className="grid grid-cols-2 gap-3 md:grid-cols-3">
          {owner.map((m) => (
            <li key={m.id} className="overflow-hidden rounded-lg border border-slate-200">
              {/* eslint-disable-next-line @next/next/no-img-element -- Google-hosted photo URLs */}
              <img src={m.thumbnailUrl ?? m.url} alt={m.description ?? t(`photos.cat.${m.category ?? "ADDITIONAL"}`)} loading="lazy" className="aspect-[3/2] w-full bg-slate-100 object-cover" />
              <div className="space-y-2 p-2 text-xs">
                <div className="flex items-center justify-between gap-2">
                  <span className="badge bg-slate-100">{t(`photos.cat.${m.category && (MEDIA_CATEGORIES as readonly string[]).includes(m.category) ? m.category : "ADDITIONAL"}`)}</span>
                  {m.takenAt && <span className="muted">{formatInZone(m.takenAt, ctx.user.timeZone, locale).split(",")[0]}</span>}
                </div>
                {canEdit && (
                  <div className="flex flex-wrap items-center gap-2">
                    <form action={setPhotoCategoryAction.bind(null, loc.id, m.id)} className="flex gap-1">
                      <select name="category" defaultValue={m.category ?? "ADDITIONAL"} aria-label={t("photos.category")} className="input py-1 text-xs">
                        {MEDIA_CATEGORIES.map((c) => <option key={c} value={c}>{t(`photos.cat.${c}`)}</option>)}
                      </select>
                      <button className="btn-ghost px-2 py-1 text-xs">{t("photos.set")}</button>
                    </form>
                    <details>
                      <summary className="cursor-pointer text-red-700">{t("photos.delete")}</summary>
                      <form action={deletePhotoAction.bind(null, loc.id, m.id)} className="mt-1">
                        <button className="btn-secondary px-2 py-1 text-xs text-red-700">{t("photos.confirmDelete")}</button>
                      </form>
                    </details>
                  </div>
                )}
              </div>
            </li>
          ))}
        </ul>
      </section>

      <section className="card space-y-3">
        <h2 className="h2">{t("photos.customers", { count: customer.length })}</h2>
        <p className="muted text-xs">{t("photos.customersHelp")}</p>
        <ul className="grid grid-cols-3 gap-2 md:grid-cols-5">
          {customer.map((m) => (
            <li key={m.id}>
              <a href={m.url} target="_blank" rel="noreferrer">
                {/* eslint-disable-next-line @next/next/no-img-element -- Google-hosted photo URLs */}
                <img src={m.thumbnailUrl ?? m.url} alt={t("photos.customerPhoto")} loading="lazy" className="aspect-square w-full rounded-md bg-slate-100 object-cover" />
              </a>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}
