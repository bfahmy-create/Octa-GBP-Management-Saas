import Link from "next/link";
import type { Prisma } from "@prisma/client";
import { db } from "@/lib/db";
import { day } from "../Flash";

const STATUS_STYLE: Record<string, string> = {
  TRIALING: "bg-sky-50 text-sky-800", ACTIVE: "bg-emerald-50 text-emerald-800", PAST_DUE: "bg-amber-50 text-amber-800",
  CANCELED: "bg-slate-100 text-slate-600", EXPIRED: "bg-red-50 text-red-700",
};

export default async function ClientsPage({ searchParams }: { searchParams: Promise<{ q?: string; status?: string; type?: string }> }) {
  const { q = "", status = "", type = "" } = await searchParams;
  const where: Prisma.WorkspaceWhereInput = {
    ...(q ? { OR: [{ name: { contains: q, mode: "insensitive" } }, { memberships: { some: { role: "OWNER", user: { email: { contains: q, mode: "insensitive" } } } } }, { invites: { some: { role: "OWNER", email: { contains: q, mode: "insensitive" } } } }] } : {}),
    ...(status ? { subscription: { status: status as never } } : {}),
    ...(type ? { isAgency: type === "agency" } : {}),
  };
  const clients = await db.workspace.findMany({
    where, orderBy: { createdAt: "desc" }, take: 300,
    include: {
      subscription: true,
      memberships: { where: { role: "OWNER" }, include: { user: { select: { email: true } } }, take: 1 },
      invites: { where: { role: "OWNER", acceptedAt: null }, take: 1 },
      _count: { select: { locations: { where: { managed: true } } } },
    },
  });
  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <h1 className="h1">Clients</h1>
        <Link href="/admin/clients/new" className="btn-primary">Add client</Link>
      </div>
      <form className="flex flex-wrap items-end gap-2">
        <input name="q" defaultValue={q} placeholder="Search name or owner email" className="input w-72" />
        <select name="status" defaultValue={status} className="input w-40">
          <option value="">All statuses</option>
          {Object.keys(STATUS_STYLE).map((s) => <option key={s}>{s}</option>)}
        </select>
        <select name="type" defaultValue={type} className="input w-40">
          <option value="">Businesses and agencies</option><option value="business">Businesses</option><option value="agency">Agencies</option>
        </select>
        <button className="btn-secondary">Filter</button>
      </form>
      <div className="card overflow-x-auto p-0">
        <table className="table">
          <thead><tr><th>Client</th><th>Owner</th><th>Type</th><th>Plan</th><th>Status</th><th>Locations</th><th>Trial ends</th><th>Joined</th></tr></thead>
          <tbody>
            {clients.map((c) => (
              <tr key={c.id}>
                <td><Link href={`/admin/clients/${c.id}`} className="font-medium text-indigo-700 hover:underline">{c.name}</Link>{c.demoMode && <span className="badge ms-2 bg-slate-100">demo</span>}</td>
                <td className="text-sm">{c.memberships[0]?.user.email ?? (c.invites[0] ? <span className="text-amber-700">{c.invites[0].email} (invited)</span> : "—")}</td>
                <td>{c.isAgency ? "Agency" : "Business"}</td>
                <td>{c.subscription?.plan ?? "—"}</td>
                <td>{c.subscription && <span className={`badge ${STATUS_STYLE[c.subscription.status]}`}>{c.subscription.status}</span>}</td>
                <td>{c._count.locations} <span className="muted">/ {c.subscription?.locationQuantity ?? 0} billed</span></td>
                <td>{c.subscription?.status === "TRIALING" ? day(c.subscription.trialEndsAt) : "—"}</td>
                <td>{day(c.createdAt)}</td>
              </tr>
            ))}
            {!clients.length && <tr><td colSpan={8} className="muted">No clients match.</td></tr>}
          </tbody>
        </table>
      </div>
    </div>
  );
}
