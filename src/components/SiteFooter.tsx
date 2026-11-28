import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { Logo } from "./Logo";

export const SUPPORT_EMAIL = "support@octaplaces.com";

export async function SiteFooter() {
  const t = await getTranslations("legal");
  return (
    <footer className="border-t border-slate-200">
      <div className="mx-auto flex max-w-6xl flex-col gap-4 px-6 py-8 text-sm text-slate-500 md:flex-row md:items-center md:justify-between">
        <div className="flex items-center gap-3">
          <Logo />
          <span>© {new Date().getFullYear()} OctaPlaces. {t("rights")}</span>
        </div>
        <nav className="flex flex-wrap gap-4">
          <Link href="/privacy" className="hover:text-slate-900">{t("privacy")}</Link>
          <Link href="/terms" className="hover:text-slate-900">{t("terms")}</Link>
          <a href={`mailto:${SUPPORT_EMAIL}`} className="hover:text-slate-900">{t("contact")}</a>
        </nav>
      </div>
    </footer>
  );
}
