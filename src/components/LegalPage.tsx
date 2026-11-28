import { getTranslations } from "next-intl/server";
import { SiteHeader } from "./SiteHeader";
import { SiteFooter } from "./SiteFooter";

export const LEGAL_UPDATED = "28 November 2026";

export async function LegalPage({ titleKey, children }: { titleKey: "privacy" | "terms"; children: React.ReactNode }) {
  const t = await getTranslations("legal");
  return (
    <>
      <SiteHeader />
      <main className="mx-auto max-w-3xl px-6 pb-20">
        <h1 className="mt-8 text-3xl font-bold tracking-tight">{t(titleKey)}</h1>
        <p className="muted mt-2">{t("updated", { date: LEGAL_UPDATED })}</p>
        <p className="muted mt-1 text-xs">{t("englishOnly")}</p>
        <article dir="ltr" lang="en" className="legal mt-8 space-y-4 text-left leading-relaxed text-slate-700">
          {children}
        </article>
      </main>
      <SiteFooter />
    </>
  );
}
