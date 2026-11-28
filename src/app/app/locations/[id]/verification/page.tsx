import { getTranslations, getLocale } from "next-intl/server";
import { requireCtx } from "@/lib/auth/session";
import { db } from "@/lib/db";
import { can } from "@/lib/rbac";
import { formatInZone } from "@/lib/time";
import { profileApiFor } from "@/lib/google/profile-api";
import type { VerificationOption, VoiceOfMerchant } from "@/lib/google/types";
import { startVerificationAction, completeVerificationAction, refreshVerificationAction } from "@/app/actions/profile-extra";
import { Flash } from "@/components/Flash";

type Vom = Partial<VoiceOfMerchant> & { pending?: { name: string; method: string; createTime: string } };

export default async function VerificationPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ started?: string; verified?: string; created?: string; error?: string }> }) {
  const ctx = await requireCtx();
  const t = await getTranslations();
  const locale = await getLocale();
  const { id } = await params;
  const sp = await searchParams;
  const loc = await db.location.findFirstOrThrow({ where: { id, workspaceId: ctx.workspace.id }, include: { connection: true } });
  const canEdit = can(ctx.role, "locations.edit");
  const vom: Vom = (loc.voiceOfMerchant as Vom | null) ?? { hasVoiceOfMerchant: loc.verified };
  const verified = vom.hasVoiceOfMerchant ?? loc.verified;
  let options: VerificationOption[] = [];
  let optionsFailed = false;
  if (!verified && !vom.pending && canEdit && loc.googleLocationName && (vom.next === "VERIFY" || !vom.next)) {
    try {
      options = await profileApiFor({ demoMode: ctx.workspace.demoMode, encryptedRefreshToken: loc.connection?.encryptedRefreshToken }).verificationOptions(loc.googleLocationName, locale);
    } catch (err) {
      console.error("[verify] options failed", err);
      optionsFailed = true;
    }
  }
  const ok = sp.created ? t("verify.created") : sp.started ? t("verify.started") : sp.verified ? t("verify.done") : null;
  const err = sp.error ? t(sp.error === "pin" ? "verify.wrongPin" : "profile.error_google") : null;

  return (
    <div className="space-y-6">
      <Flash ok={ok} error={err} />
      <section className="card space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="h2">{t("verify.status")}</h2>
          <form action={refreshVerificationAction.bind(null, loc.id)}><button className="btn-ghost text-sm">{t("verify.check")}</button></form>
        </div>
        {verified ? (
          <p className="flex items-center gap-2 text-emerald-700"><span aria-hidden>✓</span> {t("verify.verified")}</p>
        ) : (
          <p className="flex items-center gap-2 text-amber-800"><span aria-hidden>⚠</span> {t(`verify.next.${vom.pending ? "PENDING_VERIFICATION" : vom.next ?? "VERIFY"}`)}</p>
        )}
        {vom.reason && <p className="muted text-sm">{vom.reason}</p>}
        <p className="muted text-xs">{t("verify.help")}</p>
      </section>

      {vom.pending && !verified && (
        <section className="card space-y-3">
          <h2 className="h2">{t("verify.enterCode")}</h2>
          <p className="muted text-sm">{t("verify.pendingHelp", { method: t(`verify.method.${vom.pending.method}`), when: formatInZone(new Date(vom.pending.createTime), ctx.user.timeZone, locale) })}</p>
          {canEdit && (
            <form action={completeVerificationAction.bind(null, loc.id)} className="flex max-w-sm gap-2">
              <input name="pin" inputMode="numeric" autoComplete="one-time-code" pattern="[0-9]{5,8}" required dir="ltr" aria-label={t("verify.code")} placeholder={t("verify.code")} className="input" />
              <button className="btn-primary whitespace-nowrap">{t("verify.verifyButton")}</button>
            </form>
          )}
          <p className="muted text-xs">{t("verify.noCode")}</p>
        </section>
      )}

      {!verified && !vom.pending && canEdit && (
        <section className="card space-y-3">
          <h2 className="h2">{t("verify.choose")}</h2>
          {optionsFailed && <p className="text-sm text-amber-800">{t("verify.optionsFailed")}</p>}
          {!optionsFailed && options.length === 0 && <p className="muted text-sm">{t("verify.noOptions")}</p>}
          <ul className="space-y-2">
            {options.map((o) => (
              <li key={`${o.method}-${o.detail}`} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-200 p-3">
                <div>
                  <p className="font-medium">{t(`verify.method.${o.method}`)}</p>
                  {o.detail && <p className="muted text-sm" dir="auto">{o.detail}</p>}
                  <p className="muted text-xs">{t(`verify.methodHelp.${o.method}`)}</p>
                </div>
                <form action={startVerificationAction.bind(null, loc.id)}>
                  <input type="hidden" name="method" value={o.method} />
                  <input type="hidden" name="detail" value={o.detail ?? ""} />
                  <button className="btn-secondary">{t("verify.start")}</button>
                </form>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
