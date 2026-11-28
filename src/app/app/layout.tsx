import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { requireCtx } from "@/lib/auth/session";
import { can, type Permission } from "@/lib/rbac";
import { db } from "@/lib/db";
import { Logo } from "@/components/Logo";
import { LocaleSwitcher } from "@/components/LocaleSwitcher";
import { logoutAction } from "@/app/actions/auth";
import { isPlatformAdmin } from "@/lib/auth/admin";

const NAV: { href: string; key: string; perm?: Permission }[] = [
  { href: "/app", key: "dashboard" },
  { href: "/app/locations", key: "locations" },
  { href: "/app/performance", key: "performance", perm: "reports.view" },
  { href: "/app/inbox", key: "inbox", perm: "reviews.reply" },
  { href: "/app/auto-reply", key: "autoReply", perm: "autoreply.manage" },
  { href: "/app/posts", key: "posts", perm: "posts.publish" },
  { href: "/app/keywords", key: "keywords", perm: "keywords.manage" },
  { href: "/app/links", key: "links", perm: "reports.view" },
  { href: "/app/score", key: "score" },
  { href: "/app/team", key: "team", perm: "team.manage" },
  { href: "/app/notifications", key: "notifications" },
  { href: "/app/billing", key: "billing", perm: "billing.manage" },
  { href: "/app/audit", key: "audit", perm: "audit.view" },
];

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const ctx = await requireCtx();
  const t = await getTranslations();
  const [unread, sub, me] = await Promise.all([
    db.notification.count({ where: { userId: ctx.user.id, workspaceId: ctx.workspace.id, readAt: null } }),
    db.subscription.findUnique({ where: { workspaceId: ctx.workspace.id } }),
    db.user.findUnique({ where: { id: ctx.user.id }, select: { email: true, isPlatformAdmin: true } }),
  ]);
  const trialDays = sub?.status === "TRIALING" && sub.trialEndsAt ? Math.max(0, Math.ceil((sub.trialEndsAt.getTime() - Date.now()) / 86_400_000)) : null;

  return (
    <div className="flex min-h-screen">
      <aside className="hidden w-60 shrink-0 border-e border-slate-200 bg-white p-4 md:block">
        <Link href="/app"><Logo className="text-lg" /></Link>
        <p className="muted mt-1 truncate">{ctx.workspace.name}</p>
        <nav className="mt-6 space-y-1">
          {NAV.filter((n) => !n.perm || can(ctx.role, n.perm)).map((n) => (
            <Link key={n.href} href={n.href} className="flex items-center justify-between rounded-md px-3 py-2 text-sm text-slate-700 hover:bg-slate-100">
              {t(`nav.${n.key}`)}
              {n.key === "notifications" && unread > 0 && <span className="badge bg-red-100 text-red-700">{unread}</span>}
            </Link>
          ))}
        </nav>
        {isPlatformAdmin(me) && (
          <Link href="/admin" className="mt-6 block rounded-md bg-slate-900 px-3 py-2 text-sm text-white hover:bg-slate-700">OctaPlaces admin</Link>
        )}
      </aside>
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="flex items-center justify-between gap-3 border-b border-slate-200 bg-white px-6 py-3">
          <div className="text-sm text-slate-600">
            {trialDays !== null && (
              <span>
                {t("dashboard.trialLeft", { days: trialDays })} ·{" "}
                {can(ctx.role, "billing.manage") && <Link href="/app/billing" className="text-indigo-600">{t("dashboard.upgrade")}</Link>}
              </span>
            )}
          </div>
          <div className="flex items-center gap-3">
            <span className="muted hidden sm:inline">{ctx.user.name} · {t(`team.role_${ctx.role}`)}</span>
            <LocaleSwitcher />
            <form action={logoutAction}><button className="btn-ghost">{t("common.logout")}</button></form>
          </div>
        </header>
        {ctx.workspace.demoMode && <div className="bg-amber-50 px-6 py-2 text-sm text-amber-800">{t("common.demoBanner")}</div>}
        <main className="mx-auto w-full max-w-6xl flex-1 p-6">{children}</main>
      </div>
    </div>
  );
}
