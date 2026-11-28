import { getTranslations } from "next-intl/server";
import { requirePermission } from "@/lib/auth/session";
import { db } from "@/lib/db";
import { CATEGORIES } from "@/lib/ai/categories";
import { LOCALES, LOCALE_NAMES } from "@/i18n/config";
import { deleteRule, saveRule, saveTemplate, setAutoSendConsent } from "@/app/actions/app";

const MODES = ["OFF", "AI_WRITE", "AI_CLASSIFY_PRESET"] as const;

export default async function AutoReplyPage() {
  const ctx = await requirePermission("autoreply.manage");
  const t = await getTranslations();
  const ws = await db.workspace.findUniqueOrThrow({ where: { id: ctx.workspace.id }, select: { autoSendConsentAt: true } });
  const [rules, templates] = await Promise.all([
    db.autoReplyRule.findMany({ where: { workspaceId: ctx.workspace.id }, orderBy: { maxRating: "desc" } }),
    db.replyTemplate.findMany({ where: { workspaceId: ctx.workspace.id }, orderBy: [{ category: "asc" }, { language: "asc" }] }),
  ]);

  const ruleForm = (r?: (typeof rules)[number]) => (
    <form key={r?.id ?? "new"} action={saveRule} className="card space-y-3">
      {r && <input type="hidden" name="id" value={r.id} />}
      <div className="grid gap-3 md:grid-cols-4">
        <div className="md:col-span-2">
          <label className="label">{t("autoReply.mode")}</label>
          <select name="mode" defaultValue={r?.mode ?? "AI_CLASSIFY_PRESET"} className="input">
            {MODES.map((m) => <option key={m} value={m}>{t(`autoReply.mode${m}`)}</option>)}
          </select>
        </div>
        <div>
          <label className="label">{t("autoReply.stars")}</label>
          <div className="flex items-center gap-1">
            <input name="minRating" type="number" min={1} max={5} defaultValue={r?.minRating ?? 1} className="input w-16" />–
            <input name="maxRating" type="number" min={1} max={5} defaultValue={r?.maxRating ?? 5} className="input w-16" />
          </div>
        </div>
        <div>
          <label className="label">{t("autoReply.delay")}</label>
          <input name="delayMinutes" type="number" min={0} defaultValue={r?.delayMinutes ?? 30} className="input" />
        </div>
      </div>
      <details>
        <summary className="cursor-pointer text-sm text-slate-600">{t("inbox.category")}: {r?.categories.length ? r.categories.map((c) => t(`categories.${c}`)).join(", ") : t("common.all")}</summary>
        <div className="mt-2 grid grid-cols-2 gap-1 md:grid-cols-4">
          {CATEGORIES.filter((c) => c !== "spam").map((c) => (
            <label key={c} className="flex items-center gap-2 text-sm"><input type="checkbox" name="categories" value={c} defaultChecked={r?.categories.includes(c)} /> {t(`categories.${c}`)}</label>
          ))}
        </div>
      </details>
      <div className="flex flex-wrap items-center gap-4 text-sm">
        <label className="flex items-center gap-2" title={ws.autoSendConsentAt ? undefined : t("autoReply.consentNeeded")}>
          <input type="checkbox" name="requireApproval" defaultChecked={!ws.autoSendConsentAt || (r?.requireApproval ?? true)} disabled={!ws.autoSendConsentAt} /> {t("autoReply.approval")}
          {!ws.autoSendConsentAt && <input type="hidden" name="requireApproval" value="on" />}
        </label>
        <label className="flex items-center gap-2"><input type="checkbox" name="enabled" defaultChecked={r?.enabled ?? true} /> {t("autoReply.enabled")}</label>
        <button className="btn-primary ms-auto">{r ? t("common.save") : t("autoReply.addRule")}</button>
      </div>
    </form>
  );

  return (
    <div className="space-y-6">
      <h1 className="h1">{t("autoReply.title")}</h1>
      <p className="text-slate-600">{t("autoReply.intro")}</p>
      <p className="rounded-md bg-sky-50 p-2 text-sm text-sky-800">{t("autoReply.safety")}</p>
      <form action={setAutoSendConsent} className="card space-y-2">
        <h2 className="h2">{t("autoReply.consentTitle")}</h2>
        <label className="flex items-start gap-2 text-sm">
          <input type="checkbox" name="consent" defaultChecked={Boolean(ws.autoSendConsentAt)} className="mt-1" />
          <span>{t("autoReply.consentText")}</span>
        </label>
        <p className="muted text-xs">{ws.autoSendConsentAt ? t("autoReply.consentGiven", { date: ws.autoSendConsentAt.toISOString().slice(0, 10) }) : t("autoReply.consentNeeded")}</p>
        <button className="btn-secondary">{t("common.save")}</button>
      </form>
      <div className="space-y-3">
        {rules.map((r) => (
          <div key={r.id}>
            {ruleForm(r)}
            <form action={deleteRule.bind(null, r.id)} className="mt-1 text-end"><button className="btn-ghost text-xs text-red-600">{t("common.delete")}</button></form>
          </div>
        ))}
        {ruleForm()}
      </div>

      <h2 className="h2 pt-4">{t("autoReply.templates")}</h2>
      <p className="muted">{t("autoReply.templatesHelp", { name: "{name}", business: "{business}" })}</p>
      <div className="grid gap-3 md:grid-cols-2">
        {templates.map((tpl) => (
          <form key={tpl.id} action={saveTemplate} className="card space-y-2">
            <input type="hidden" name="category" value={tpl.category} />
            <input type="hidden" name="language" value={tpl.language} />
            <div className="flex justify-between text-sm"><b>{t(`categories.${tpl.category}`)}</b><span className="badge bg-slate-100">{tpl.language.toUpperCase()}</span></div>
            <textarea dir="auto" name="body" defaultValue={tpl.body} className="input min-h-20" />
            <button className="btn-secondary">{t("common.save")}</button>
          </form>
        ))}
        <form action={saveTemplate} className="card space-y-2 border-dashed">
          <b className="text-sm">{t("autoReply.addTemplate")}</b>
          <div className="flex gap-2">
            <select name="category" className="input">{CATEGORIES.map((c) => <option key={c} value={c}>{t(`categories.${c}`)}</option>)}</select>
            <select name="language" className="input w-36">{LOCALES.map((l) => <option key={l} value={l}>{LOCALE_NAMES[l]}</option>)}</select>
          </div>
          <textarea dir="auto" name="body" className="input min-h-20" required />
          <button className="btn-primary">{t("common.save")}</button>
        </form>
      </div>
    </div>
  );
}
