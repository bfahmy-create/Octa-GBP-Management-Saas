import Link from "next/link";
import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { requireCtx } from "@/lib/auth/session";
import { db } from "@/lib/db";
import { canAccessLocation } from "@/lib/rbac";
import { Tabs } from "./Tabs";

export default async function LocationLayout({ params, children }: { params: Promise<{ id: string }>; children: React.ReactNode }) {
  const ctx = await requireCtx();
  const t = await getTranslations();
  const { id } = await params;
  const loc = await db.location.findFirst({
    where: { id, workspaceId: ctx.workspace.id },
    select: { id: true, title: true, primaryCategory: true, address: true, city: true, verified: true, canHaveFoodMenus: true, _count: { select: { trackedLinks: { where: { archivedAt: null } }, guardianEvents: { where: { resolvedAt: null } } } } },
  });
  if (!loc || !canAccessLocation(ctx.scope, id)) notFound();
  const base = `/app/locations/${loc.id}`;
  return (
    <div className="max-w-4xl space-y-5">
      <Link href="/app/locations" className="muted hover:underline">← {t("nav.locations")}</Link>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="h1">{loc.title}</h1>
          <p className="muted">{[loc.primaryCategory, loc.address, loc.city].filter(Boolean).join(" · ")}</p>
        </div>
        <div className="flex gap-2">
          <Link href={`/app/performance?loc=${loc.id}`} className="btn-secondary">{t("nav.performance")}</Link>
          <Link href={`/app/links?loc=${loc.id}`} className="btn-secondary">{t("nav.links")} ({loc._count.trackedLinks})</Link>
        </div>
      </div>
      <Tabs
        base={base}
        tabs={[
          { href: "", label: t("profile.tabInfo"), badge: loc._count.guardianEvents ? String(loc._count.guardianEvents) : undefined },
          { href: "/attributes", label: t("profile.tabAttributes") },
          { href: "/services", label: loc.canHaveFoodMenus ? t("profile.tabServicesMenu") : t("profile.tabServices") },
          { href: "/photos", label: t("profile.tabPhotos") },
          { href: "/verification", label: t("profile.tabVerification"), badge: loc.verified ? undefined : "!" },
        ]}
      />
      {children}
    </div>
  );
}
