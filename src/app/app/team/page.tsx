import { getTranslations } from "next-intl/server";
import { requirePermission } from "@/lib/auth/session";
import { db } from "@/lib/db";
import { ROLES, canAssignRole } from "@/lib/rbac";
import { inviteMember, updateMember } from "@/app/actions/app";

export default async function TeamPage() {
  const ctx = await requirePermission("team.manage");
  const t = await getTranslations();
  const [members, invites, locations] = await Promise.all([
    db.membership.findMany({ where: { workspaceId: ctx.workspace.id }, include: { user: true, allowedLocations: true }, orderBy: { createdAt: "asc" } }),
    db.invite.findMany({ where: { workspaceId: ctx.workspace.id, acceptedAt: null, expiresAt: { gt: new Date() } } }),
    db.location.findMany({ where: { workspaceId: ctx.workspace.id }, orderBy: { title: "asc" }, select: { id: true, title: true } }),
  ]);
  const assignable = ROLES.filter((r) => canAssignRole(ctx.role, r));
  const base = process.env.APP_URL ?? "http://localhost:3000";

  const locationChecks = (selected: string[]) => (
    <div className="grid max-h-40 gap-1 overflow-y-auto rounded border border-slate-200 p-2 md:grid-cols-2">
      {locations.map((l) => (
        <label key={l.id} className="flex items-center gap-2 text-sm"><input type="checkbox" name="locationIds" value={l.id} defaultChecked={selected.includes(l.id)} /> {l.title}</label>
      ))}
    </div>
  );

  return (
    <div className="space-y-6">
      <h1 className="h1">{t("team.title")}</h1>
      <div className="grid gap-2 md:grid-cols-5">
        {ROLES.map((r) => (
          <div key={r} className="card p-3"><b className="text-sm">{t(`team.role_${r}`)}</b><p className="muted text-xs">{t(`team.roleHelp_${r}`)}</p></div>
        ))}
      </div>

      <section className="space-y-3">
        {members.map((m) => {
          const editable = m.userId !== ctx.user.id && canAssignRole(ctx.role, m.role);
          return (
            <form key={m.id} action={updateMember} className="card space-y-2">
              <input type="hidden" name="membershipId" value={m.id} />
              <div className="flex flex-wrap items-center gap-3">
                <div className="flex-1"><b>{m.user.name}</b> <span className="muted">{m.user.email}</span></div>
                <select name="role" defaultValue={m.role} disabled={!editable} className="input w-40">
                  {(editable ? assignable : [m.role]).map((r) => <option key={r} value={r}>{t(`team.role_${r}`)}</option>)}
                </select>
              </div>
              {editable && (
                <details>
                  <summary className="cursor-pointer text-sm">{t("team.access")}: {m.allLocations ? t("team.allLocations") : t("team.someLocations", { count: m.allowedLocations.length })}</summary>
                  <label className="my-2 flex items-center gap-2 text-sm"><input type="checkbox" name="allLocations" defaultChecked={m.allLocations} /> {t("team.allLocations")}</label>
                  {locationChecks(m.allowedLocations.map((a) => a.locationId))}
                  <button className="btn-secondary mt-2">{t("common.save")}</button>
                </details>
              )}
            </form>
          );
        })}
      </section>

      <form action={inviteMember} className="card space-y-3">
        <h2 className="h2">{t("team.invite")}</h2>
        <div className="flex flex-wrap gap-2">
          <input name="email" type="email" required className="input max-w-sm" placeholder="name@company.com" />
          <select name="role" className="input w-44" defaultValue="RESPONDER">{assignable.map((r) => <option key={r} value={r}>{t(`team.role_${r}`)}</option>)}</select>
        </div>
        <p className="muted">{t("team.access")} ({t("team.allLocations")} = {t("common.none")})</p>
        {locationChecks([])}
        <button className="btn-primary">{t("team.invite")}</button>
      </form>

      {invites.length > 0 && (
        <section className="card">
          <h2 className="h2 mb-2">{t("team.pending")}</h2>
          <ul className="space-y-1 text-sm">
            {invites.map((i) => <li key={i.id}>{i.email} · {t(`team.role_${i.role}`)} · <code className="text-xs">{base}/invite/{i.token}</code></li>)}
          </ul>
        </section>
      )}
    </div>
  );
}
