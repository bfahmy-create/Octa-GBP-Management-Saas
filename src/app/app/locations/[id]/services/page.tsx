import { getTranslations, getLocale } from "next-intl/server";
import { requireCtx } from "@/lib/auth/session";
import { db } from "@/lib/db";
import { can } from "@/lib/rbac";
import { profileApiFor } from "@/lib/google/profile-api";
import { DIETARY, type CategoryDetails, type FoodMenu, type ServiceItem } from "@/lib/google/types";
import { currencyFor } from "@/lib/countries";
import { saveServicesAction, saveMenuAction } from "@/app/actions/profile-extra";
import { Flash } from "@/components/Flash";
import { ServicesEditor } from "@/components/profile/ServicesEditor";
import { MenuEditor } from "@/components/profile/MenuEditor";

export default async function ServicesPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ saved?: string; error?: string }> }) {
  const ctx = await requireCtx();
  const t = await getTranslations();
  const locale = await getLocale();
  const { id } = await params;
  const sp = await searchParams;
  const loc = await db.location.findFirstOrThrow({ where: { id, workspaceId: ctx.workspace.id }, include: { connection: true } });
  const canEdit = can(ctx.role, "locations.edit");
  const currency = currencyFor(loc.country, ctx.workspace.currency);
  const catIds = [loc.primaryCategoryId, ...loc.additionalCategoryIds].filter(Boolean) as string[];
  let details: CategoryDetails[] = [];
  try {
    details = await profileApiFor({ demoMode: ctx.workspace.demoMode, encryptedRefreshToken: loc.connection?.encryptedRefreshToken }).categoryDetails(catIds, loc.country ?? "US", locale);
  } catch (err) {
    console.error("[services] category details failed", err);
  }
  const offered = details.flatMap((c) => c.serviceTypes.map((s) => ({ ...s, category: c.name })));
  const categories = catIds.map((cid, i) => ({ id: cid, name: details.find((d) => d.id === cid)?.name ?? (i === 0 ? loc.primaryCategory : loc.additionalCategories[i - 1]) ?? cid }));
  const items = (loc.serviceItems as unknown as ServiceItem[] | null) ?? [];
  const menus = (loc.foodMenu as unknown as FoodMenu[] | null) ?? [];

  return (
    <div className="space-y-6">
      <Flash ok={sp.saved ? t("profile.saved") : null} error={sp.error ? t("profile.error_google") : null} />
      {catIds.length === 0 && <p className="rounded-md bg-amber-50 p-3 text-sm text-amber-800">{t("services.needCategory")}</p>}
      <form action={saveServicesAction.bind(null, loc.id)} className="space-y-4">
        <ServicesEditor
          offered={offered}
          categories={categories}
          initial={items}
          currency={currency}
          disabled={!canEdit}
          labels={{
            offered: t("services.offered"), offeredHelp: t("services.offeredHelp"), custom: t("services.custom"), customHelp: t("services.customHelp"),
            name: t("services.name"), description: t("services.description"), price: t("services.price"), category: t("services.category"),
            addCustom: t("services.addCustom"), remove: t("profile.remove"), none: t("services.noneOffered"),
          }}
        />
        {canEdit && <button className="btn-primary">{t("services.save")}</button>}
      </form>

      {loc.canHaveFoodMenus && (
        <form action={saveMenuAction.bind(null, loc.id)} className="card space-y-4">
          <h2 className="h2">{t("menu.title")}</h2>
          <p className="muted text-xs">{t("menu.help")}</p>
          <MenuEditor
            initial={menus}
            currency={currency}
            disabled={!canEdit}
            labels={{
              menuName: t("menu.menuName"), menuLink: t("menu.menuLink"), section: t("menu.section"), addSection: t("menu.addSection"), item: t("menu.item"),
              addItem: t("menu.addItem"), description: t("services.description"), price: t("services.price"), remove: t("profile.remove"), addMenu: t("menu.addMenu"),
              spicy: t("menu.spiciness"), notSpicy: t("menu.notSpicy"),
              dietary: Object.fromEntries(DIETARY.map((d) => [d, t(`menu.dietary.${d}`)])),
              spice: { MILD: t("menu.spice.MILD"), MEDIUM: t("menu.spice.MEDIUM"), HOT: t("menu.spice.HOT") },
            }}
          />
          {canEdit && <button className="btn-primary">{t("menu.save")}</button>}
        </form>
      )}
      <p className="muted text-xs">{t("services.productsNote")}</p>
    </div>
  );
}
