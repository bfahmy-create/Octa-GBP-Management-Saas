import { getTranslations, getLocale } from "next-intl/server";
import { requirePermission } from "@/lib/auth/session";
import { db } from "@/lib/db";
import { formatInZone } from "@/lib/time";

export default async function AuditPage() {
  const ctx = await requirePermission("audit.view");
  const t = await getTranslations("audit");
  const locale = await getLocale();
  const logs = await db.auditLog.findMany({ where: { workspaceId: ctx.workspace.id }, orderBy: { createdAt: "desc" }, take: 200 });
  const users = await db.user.findMany({ where: { id: { in: logs.map((l) => l.actorId).filter(Boolean) as string[] } } });
  const name = (id: string | null, type: string) => (type === "ai" ? t("ai") : type === "system" ? t("system") : users.find((u) => u.id === id)?.name ?? "–");
  return (
    <div className="space-y-4">
      <h1 className="h1">{t("title")}</h1>
      <div className="card overflow-x-auto p-0">
        <table className="table">
          <thead><tr><th>{t("when")}</th><th>{t("who")}</th><th>{t("what")}</th><th /></tr></thead>
          <tbody>
            {logs.map((l) => (
              <tr key={l.id}>
                <td className="muted whitespace-nowrap">{formatInZone(l.createdAt, ctx.user.timeZone, locale)}</td>
                <td>{name(l.actorId, l.actorType)}</td>
                <td><code className="text-xs">{l.action}</code></td>
                <td dir="auto" className="max-w-md truncate text-xs text-slate-500">{l.after ? JSON.stringify(l.after) : ""}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
