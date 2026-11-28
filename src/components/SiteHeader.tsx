import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { Logo } from "./Logo";
import { LocaleSwitcher } from "./LocaleSwitcher";

export async function SiteHeader() {
  const t = await getTranslations();
  return (
    <header className="mx-auto flex max-w-6xl items-center justify-between px-6 py-5">
      <Link href="/"><Logo className="text-xl" /></Link>
      <nav className="flex items-center gap-3">
        <Link href="/pricing" className="btn-ghost">{t("landing.ctaPricing")}</Link>
        <Link href="/login" className="btn-ghost">{t("auth.login")}</Link>
        <Link href="/signup" className="btn-primary">{t("landing.ctaTrial")}</Link>
        <LocaleSwitcher />
      </nav>
    </header>
  );
}
