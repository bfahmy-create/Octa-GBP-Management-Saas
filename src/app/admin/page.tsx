import Link from "next/link";
import { db } from "@/lib/db";
import { getCatalog } from "@/lib/billing/catalog";
import { quote } from "@/lib/billing/plans";
import { setPlatformAdminAction } from "@/app/actions/admin";
import { Flash, usd } from "./Flash";

export default async function AdminOverview({ searchParams }: { searchParams: Promise<{ saved?: string; error?: string }> }) {
  const sp = await searchParams;
  const [catalog, subs, workspaces, users, managedLocations, admins, newThisWeek] = await Promise.all([
    getCatalog(),
    db.subscription.findMany(),
    db.workspace.count(),
    db.user.count(),
    db.location.count({ where: { managed: true } }),
    db.user.findMany({ where: { isPlatformAdmin: true }, select: { email: true, name: true } }),
    db.workspace.count({ where: { createdAt: { gte: new Date(Date.now() - 7 * 86_400_000) } } }),
  ]);
  const by = (s: string) => subs.filter((x) => x.status === s).length;
  const active = subs.filter((s) => s.status === "ACTIVE");
  const mrr = active.reduce((sum, s) => {
    const q = quote(s.plan, Math.max(1, s.locationQuantity), s.interval, catalog);
    return sum + (s.interval === "YEAR" ? Math.round(q.periodCentsUsd / 12) : q.monthlyCentsUsd);
  }, 0);
  const envAdmins = (process.env.PLATFORM_ADMIN_EMAILS ?? "").split(",").map((e) => e.trim()).filter(Boolean);

  const kpis = [
    ["Clients (workspaces)", workspaces],
    ["New in the last 7 days", newThisWeek],
    ["On trial", by("TRIALING")],
    ["Paying", by("ACTIVE")],
    ["Past due / canceled / expired", by("PAST_DUE") + by("CANCELED") + by("EXPIRED")],
    ["Users", users],
    ["Managed locations", managedLocations],
    ["Estimated MRR (USD, current prices)", usd(mrr)],
  ] as const;

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <h1 className="h1">Overview</h1>
        <Link href="/admin/clients/new" className="btn-primary">Add client</Link>
      </div>
      <Flash {...sp} />
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {kpis.map(([label, value]) => (
          <div key={label} className="card"><p className="muted">{label}</p><p className="mt-1 text-2xl font-bold">{value}</p></div>
        ))}
      </div>
      <section className="card space-y-3">
        <h2 className="h2">Admins</h2>
        <p className="muted">People who can open this admin panel. They need an OctaPlaces login first.</p>
        <ul className="text-sm">
          {admins.map((a) => <li key={a.email}>{a.name} · {a.email}</li>)}
          {envAdmins.map((e) => <li key={e}>{e} <span className="badge bg-slate-100">from PLATFORM_ADMIN_EMAILS</span></li>)}
        </ul>
        <form action={setPlatformAdminAction} className="flex flex-wrap items-end gap-2">
          <div><label className="label" htmlFor="email">Email</label><input id="email" name="email" type="email" required className="input w-72" /></div>
          <button name="grant" value="1" className="btn-secondary">Make admin</button>
          <button name="grant" value="0" className="btn-ghost">Remove admin</button>
        </form>
      </section>
    </div>
  );
}
