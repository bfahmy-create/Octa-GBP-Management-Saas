import Link from "next/link";
import { notFound } from "next/navigation";
import { db } from "@/lib/db";
import { getCatalog } from "@/lib/billing/catalog";
import { quote } from "@/lib/billing/plans";
import { CURRENCIES } from "@/lib/billing/currency";
import { extendTrialAction, updateClientAction } from "@/app/actions/admin";
import { Flash, day, isoDay, usd } from "../../Flash";

export default async function ClientPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ saved?: string; error?: string; created?: string }> }) {
  const { id } = await params;
  const sp = await searchParams;
  const [ws, catalog] = await Promise.all([
    db.workspace.findUnique({
      where: { id },
      include: {
        subscription: true,
        memberships: { include: { user: { select: { name: true, email: true, createdAt: true } } } },
        invites: { where: { acceptedAt: null }, orderBy: { expiresAt: "desc" } },
        googleConnections: { select: { googleEmail: true, status: true, lastSyncedAt: true } },
        _count: { select: { locations: true, conversations: true, posts: true } },
      },
    }),
    getCatalog(),
  ]);
  if (!ws) notFound();
  const managed = await db.location.count({ where: { workspaceId: id, managed: true } });
  const sub = ws.subscription;
  const q = sub ? quote(sub.plan, Math.max(1, sub.locationQuantity, managed), sub.interval, catalog) : null;
  const base = process.env.APP_URL ?? "http://localhost:3000";

  return (
    <div className="max-w-4xl space-y-6">
      <Link href="/admin/clients" className="muted hover:underline">← Clients</Link>
      <div className="flex flex-wrap items-center gap-3">
        <h1 className="h1">{ws.name}</h1>
        <span className="badge bg-slate-100">{ws.isAgency ? "Agency" : "Business"}</span>
        {ws.demoMode && <span className="badge bg-slate-100">demo data</span>}
      </div>
      <Flash {...sp} />

      {ws.invites.length > 0 && (
        <section className="card space-y-2 border-amber-300">
          <h2 className="h2">Pending invites</h2>
          <p className="muted">Send this link to the person. It expires on the date shown.</p>
          {ws.invites.map((i) => (
            <div key={i.id} className="text-sm">
              <p>{i.email} · {i.role} · expires {day(i.expiresAt)}</p>
              <code className="block break-all rounded bg-slate-100 p-2">{`${base}/invite/${i.token}`}</code>
            </div>
          ))}
        </section>
      )}

      <section className="grid gap-4 sm:grid-cols-4">
        <div className="card"><p className="muted">Managed locations</p><p className="text-2xl font-bold">{managed} <span className="text-sm font-normal text-slate-500">of {ws._count.locations}</span></p></div>
        <div className="card"><p className="muted">Reviews &amp; messages</p><p className="text-2xl font-bold">{ws._count.conversations}</p></div>
        <div className="card"><p className="muted">Posts</p><p className="text-2xl font-bold">{ws._count.posts}</p></div>
        <div className="card"><p className="muted">Price at current rates</p><p className="text-2xl font-bold">{q ? usd(q.periodCentsUsd) : "—"}</p><p className="muted">{sub?.interval === "YEAR" ? "per year" : "per month"}, USD</p></div>
      </section>

      <section className="card space-y-4">
        <h2 className="h2">Plan and subscription</h2>
        <form action={updateClientAction.bind(null, id)} className="grid gap-4 sm:grid-cols-3">
          <div><label className="label" htmlFor="plan">Plan</label>
            <select id="plan" name="plan" defaultValue={sub?.plan ?? "GROWTH"} className="input"><option>SOLO</option><option>GROWTH</option><option>AGENCY</option></select></div>
          <div><label className="label" htmlFor="status">Status</label>
            <select id="status" name="status" defaultValue={sub?.status ?? "TRIALING"} className="input">{["TRIALING", "ACTIVE", "PAST_DUE", "CANCELED", "EXPIRED"].map((s) => <option key={s}>{s}</option>)}</select></div>
          <div><label className="label" htmlFor="interval">Billing</label>
            <select id="interval" name="interval" defaultValue={sub?.interval ?? "MONTH"} className="input"><option value="MONTH">Monthly</option><option value="YEAR">Yearly</option></select></div>
          <div><label className="label" htmlFor="locations">Billed locations</label><input id="locations" name="locations" type="number" min={0} defaultValue={sub?.locationQuantity ?? 0} className="input" /></div>
          <div><label className="label" htmlFor="currency">Currency</label>
            <select id="currency" name="currency" defaultValue={sub?.currency ?? ws.currency} className="input">{Object.keys(CURRENCIES).map((c) => <option key={c}>{c}</option>)}</select></div>
          <label className="mt-6 flex items-center gap-2"><input type="checkbox" name="isAgency" defaultChecked={ws.isAgency} /> Agency account</label>
          <div><label className="label" htmlFor="trialEndsAt">Trial ends</label><input id="trialEndsAt" name="trialEndsAt" type="date" defaultValue={isoDay(sub?.trialEndsAt)} className="input" /></div>
          <div><label className="label" htmlFor="currentPeriodEnd">Paid until</label><input id="currentPeriodEnd" name="currentPeriodEnd" type="date" defaultValue={isoDay(sub?.currentPeriodEnd)} className="input" /></div>
          <div className="flex items-end"><button className="btn-primary">Save changes</button></div>
        </form>
        <form action={extendTrialAction.bind(null, id)} className="flex flex-wrap items-end gap-2 border-t border-slate-200 pt-4">
          <div><label className="label" htmlFor="days">Extend free trial by (days)</label><input id="days" name="days" type="number" min={1} max={365} defaultValue={7} className="input w-32" /></div>
          <button className="btn-secondary">Extend trial</button>
          <p className="muted">Puts the client back on trial if it had expired.</p>
        </form>
      </section>

      <section className="card space-y-2">
        <h2 className="h2">Team</h2>
        <table className="table">
          <thead><tr><th>Name</th><th>Email</th><th>Role</th><th>Joined</th></tr></thead>
          <tbody>
            {ws.memberships.map((m) => <tr key={m.id}><td>{m.user.name}</td><td>{m.user.email}</td><td>{m.role}</td><td>{day(m.user.createdAt)}</td></tr>)}
            {!ws.memberships.length && <tr><td colSpan={4} className="muted">No members yet. The owner joins with the invite link above.</td></tr>}
          </tbody>
        </table>
      </section>

      <section className="card space-y-2">
        <h2 className="h2">Google connections</h2>
        {ws.googleConnections.length ? (
          <ul className="text-sm">{ws.googleConnections.map((g) => <li key={g.googleEmail}>{g.googleEmail} · {g.status} · last sync {day(g.lastSyncedAt)}</li>)}</ul>
        ) : <p className="muted">Not connected yet.</p>}
      </section>

      <p className="muted">Workspace created {day(ws.createdAt)} · time zone {ws.timeZone} · language {ws.defaultLocale}</p>
    </div>
  );
}
