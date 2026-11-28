import { getTranslations, getLocale } from "next-intl/server";
import { requireCtx } from "@/lib/auth/session";
import { db } from "@/lib/db";
import { EVENTS, DEFAULT_PREFS } from "@/lib/services/notify";
import { formatInZone } from "@/lib/time";
import { markAllRead, saveNotificationPrefs } from "@/app/actions/app";
import { setGoogleAlertsAction } from "@/app/actions/profile-extra";
import { can } from "@/lib/rbac";

export default async function NotificationsPage({ searchParams }: { searchParams: Promise<{ alerts?: string }> }) {
  const ctx = await requireCtx();
  const t = await getTranslations("notifications");
  const { alerts } = await searchParams;
  const ws = await db.workspace.findUniqueOrThrow({ where: { id: ctx.workspace.id }, select: { googleAlerts: true } });
  const locale = await getLocale();
  const [prefs, recent] = await Promise.all([
    db.notificationPreference.findMany({ where: { membershipId: ctx.membershipId } }),
    db.notification.findMany({ where: { userId: ctx.user.id, workspaceId: ctx.workspace.id }, orderBy: { createdAt: "desc" }, take: 30 }),
  ]);
  const get = (event: string, channel: "IN_APP" | "EMAIL") => prefs.find((p) => p.event === event && p.channel === channel);
  const quiet = prefs.find((p) => p.quietStart);

  return (
    <div className="space-y-6">
      <h1 className="h1">{t("title")}</h1>
      <p className="text-slate-600">{t("intro")}</p>
      <section className="card space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="h2">{t("alertsTitle")}</h2>
          <span className={`badge ${ws.googleAlerts ? "bg-emerald-50 text-emerald-800" : "bg-slate-100"}`}>{ws.googleAlerts ? t("alertsOn") : t("alertsOff")}</span>
        </div>
        <p className="muted text-sm">{t("alertsHelp")}</p>
        {alerts === "not_configured" && <p className="rounded-md bg-amber-50 p-2 text-sm text-amber-800">{t("alertsNotConfigured")}</p>}
        {alerts === "error" && <p className="rounded-md bg-red-50 p-2 text-sm text-red-800">{t("alertsError")}</p>}
        {can(ctx.role, "google.connect") && (
          <form action={setGoogleAlertsAction.bind(null, !ws.googleAlerts)}>
            <button className={ws.googleAlerts ? "btn-secondary" : "btn-primary"}>{ws.googleAlerts ? t("alertsTurnOff") : t("alertsTurnOn")}</button>
          </form>
        )}
      </section>
      <form action={saveNotificationPrefs} className="card space-y-4 overflow-x-auto">
        <table className="table">
          <thead><tr><th>{t("event")}</th><th>{t("inApp")}</th><th>{t("email")}</th></tr></thead>
          <tbody>
            {EVENTS.map((ev) => {
              const inApp = get(ev, "IN_APP");
              const email = get(ev, "EMAIL");
              return (
                <tr key={ev}>
                  <td>{t(`ev.${ev}`)}<input type="hidden" name="event" value={ev} /></td>
                  <td><input type="checkbox" name={`inApp:${ev}`} defaultChecked={inApp ? inApp.mode !== "OFF" : DEFAULT_PREFS[ev].inApp} /></td>
                  <td>
                    <select name={`email:${ev}`} defaultValue={email?.mode ?? DEFAULT_PREFS[ev].email} className="rounded border border-slate-300 px-2 py-1 text-sm">
                      <option value="INSTANT">{t("instant")}</option><option value="HOURLY">{t("hourly")}</option><option value="DAILY">{t("daily")}</option><option value="OFF">{t("off")}</option>
                    </select>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
        <div className="flex flex-wrap items-end gap-3">
          <span className="label">{t("quiet")} · {ctx.user.timeZone}</span>
          <label className="text-sm">{t("from")} <input type="time" name="quietStart" defaultValue={quiet?.quietStart ?? ""} className="input w-32" /></label>
          <label className="text-sm">{t("to")} <input type="time" name="quietEnd" defaultValue={quiet?.quietEnd ?? ""} className="input w-32" /></label>
          <button className="btn-primary ms-auto">Save</button>
        </div>
      </form>

      <section className="card">
        <div className="mb-2 flex items-center justify-between">
          <h2 className="h2">{t("unread")}: {recent.filter((n) => !n.readAt).length}</h2>
          <form action={markAllRead}><button className="btn-secondary">{t("markRead")}</button></form>
        </div>
        <ul className="divide-y divide-slate-100">
          {recent.map((n) => (
            <li key={n.id} className={`py-2 text-sm ${n.readAt ? "text-slate-500" : ""}`}>
              <a href={n.link ?? "#"} className="block"><b dir="auto">{n.title}</b> <span className="muted">· {formatInZone(n.createdAt, ctx.user.timeZone, locale)}</span><span dir="auto" className="block line-clamp-1">{n.body}</span></a>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}
