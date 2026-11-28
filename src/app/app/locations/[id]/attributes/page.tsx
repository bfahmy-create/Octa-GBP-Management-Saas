import { getTranslations, getLocale } from "next-intl/server";
import { requireCtx } from "@/lib/auth/session";
import { db } from "@/lib/db";
import { can } from "@/lib/rbac";
import { profileApiFor } from "@/lib/google/profile-api";
import type { AttributeMeta, AttributeValue } from "@/lib/google/types";
import { saveAttributesAction } from "@/app/actions/profile-extra";
import { Flash } from "@/components/Flash";

// Social profiles first, then links, then everything else in Google's order.
const groupRank = (meta: AttributeMeta[]) => (g: string) => {
  const first = meta.find((m) => m.group === g);
  if (first?.id.startsWith("attributes/url_") && /facebook|instagram|linkedin|tiktok|twitter|youtube|pinterest/.test(first.id)) return 0;
  if (first?.type === "URL") return 1;
  return 2;
};

export default async function AttributesPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ saved?: string; error?: string }> }) {
  const ctx = await requireCtx();
  const t = await getTranslations();
  const locale = await getLocale();
  const { id } = await params;
  const sp = await searchParams;
  const loc = await db.location.findFirstOrThrow({ where: { id, workspaceId: ctx.workspace.id }, include: { connection: true } });
  const canEdit = can(ctx.role, "locations.edit");
  const values = (loc.attributes as unknown as AttributeValue[] | null) ?? [];
  let meta: AttributeMeta[] = [];
  let failed = false;
  try {
    if (loc.googleLocationName) meta = await profileApiFor({ demoMode: ctx.workspace.demoMode, encryptedRefreshToken: loc.connection?.encryptedRefreshToken }).attributeMeta(loc.googleLocationName, locale);
  } catch (err) {
    console.error("[attributes] metadata failed", err);
    failed = true;
  }
  const groups = [...new Set(meta.map((m) => m.group || t("attributes.other")))];
  const rank = groupRank(meta);
  groups.sort((a, b) => rank(a) - rank(b));
  const val = (mid: string) => values.find((v) => v.id === mid);

  return (
    <div className="space-y-6">
      <Flash ok={sp.saved ? t("profile.saved") : null} error={sp.error ? t(sp.error === "url" ? "attributes.errorUrl" : "profile.error_google") : null} />
      <p className="muted text-sm">{t("attributes.help")}</p>
      {failed && <p className="rounded-md bg-amber-50 p-3 text-sm text-amber-800">{t("attributes.loadFailed")}</p>}
      {!failed && meta.length === 0 && <p className="muted">{t("attributes.none")}</p>}
      {meta.length > 0 && (
        <form action={saveAttributesAction.bind(null, loc.id)} className="space-y-6">
          <fieldset disabled={!canEdit} className="space-y-6">
            {groups.map((g) => (
              <section key={g} className="card space-y-3">
                <h2 className="h2">{g}</h2>
                <div className="grid gap-3 md:grid-cols-2">
                  {meta.filter((m) => (m.group || t("attributes.other")) === g).map((m) => {
                    const v = val(m.id);
                    const key = `attr.${m.id}`;
                    if (m.type === "BOOL") {
                      return (
                        <div key={m.id} className="flex items-center justify-between gap-3 rounded-lg border border-slate-100 px-3 py-2">
                          <label htmlFor={key} className="text-sm">{m.name}</label>
                          <select id={key} name={key} defaultValue={v?.bool === undefined ? "" : v.bool ? "yes" : "no"} className="input w-28">
                            <option value="">{t("attributes.notSet")}</option>
                            <option value="yes">{t("attributes.yes")}</option>
                            <option value="no">{t("attributes.no")}</option>
                          </select>
                        </div>
                      );
                    }
                    if (m.type === "ENUM") {
                      return (
                        <div key={m.id}>
                          <label htmlFor={key} className="label">{m.name}</label>
                          <select id={key} name={key} defaultValue={v?.enumValue ?? ""} className="input">
                            <option value="">{t("attributes.notSet")}</option>
                            {m.options.map((o) => <option key={o.value} value={o.value}>{o.name}</option>)}
                          </select>
                        </div>
                      );
                    }
                    if (m.type === "REPEATED_ENUM") {
                      return (
                        <fieldset key={m.id} className="md:col-span-2">
                          <legend className="label">{m.name}</legend>
                          <div className="flex flex-wrap gap-3 text-sm">
                            {m.options.map((o) => (
                              <label key={o.value} className="flex items-center gap-1.5"><input type="checkbox" name={key} value={o.value} defaultChecked={v?.set?.includes(o.value)} /> {o.name}</label>
                            ))}
                          </div>
                        </fieldset>
                      );
                    }
                    return (
                      <div key={m.id}>
                        <label htmlFor={key} className="label">{m.name}</label>
                        <input id={key} name={key} type="url" dir="ltr" placeholder="https://" defaultValue={v?.uris?.[0] ?? ""} className="input" />
                      </div>
                    );
                  })}
                </div>
              </section>
            ))}
            {canEdit && <button className="btn-primary">{t("profile.saveToGoogle")}</button>}
          </fieldset>
        </form>
      )}
    </div>
  );
}
