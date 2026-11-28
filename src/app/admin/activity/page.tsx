import { db } from "@/lib/db";
import { day } from "../Flash";

export default async function ActivityPage() {
  const rows = await db.platformAuditLog.findMany({ orderBy: { createdAt: "desc" }, take: 200 });
  const actors = await db.user.findMany({ where: { id: { in: [...new Set(rows.map((r) => r.actorId))] } }, select: { id: true, email: true } });
  const ws = await db.workspace.findMany({ where: { id: { in: rows.flatMap((r) => (r.workspaceId ? [r.workspaceId] : [])) } }, select: { id: true, name: true } });
  const email = new Map(actors.map((a) => [a.id, a.email]));
  const wsName = new Map(ws.map((w) => [w.id, w.name]));
  return (
    <div className="space-y-6">
      <h1 className="h1">Activity log</h1>
      <p className="muted">Every change made in this admin panel.</p>
      <div className="card overflow-x-auto p-0">
        <table className="table">
          <thead><tr><th>When</th><th>Who</th><th>Action</th><th>Client</th><th>Details</th></tr></thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.id}>
                <td className="whitespace-nowrap">{day(r.createdAt)} {r.createdAt.toISOString().slice(11, 16)} UTC</td>
                <td>{email.get(r.actorId) ?? r.actorId}</td>
                <td><code>{r.action}</code></td>
                <td>{r.workspaceId ? wsName.get(r.workspaceId) ?? "deleted" : "—"}</td>
                <td className="max-w-md truncate text-xs text-slate-500" title={JSON.stringify(r.after)}>{r.after ? JSON.stringify(r.after).slice(0, 140) : ""}</td>
              </tr>
            ))}
            {!rows.length && <tr><td colSpan={5} className="muted">Nothing yet.</td></tr>}
          </tbody>
        </table>
      </div>
    </div>
  );
}
