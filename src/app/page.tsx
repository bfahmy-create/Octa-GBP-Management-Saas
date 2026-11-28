import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { SiteHeader } from "@/components/SiteHeader";
import { SiteFooter } from "@/components/SiteFooter";

export default async function Landing() {
  const t = await getTranslations("landing");
  const features = [1, 2, 3, 4, 5, 6] as const;
  return (
    <>
      <SiteHeader />
      <main className="mx-auto max-w-6xl px-6 pb-24">
        <section className="py-16 text-center">
          <p className="badge bg-indigo-50 text-indigo-700">{t("tagline")}</p>
          <h1 className="mx-auto mt-4 max-w-3xl text-4xl font-bold tracking-tight md:text-5xl">{t("headline")}</h1>
          <p className="mx-auto mt-5 max-w-2xl text-lg text-slate-600">{t("sub")}</p>
          <div className="mt-8 flex justify-center gap-3">
            <Link href="/signup" className="btn-primary px-6 py-3 text-base">{t("ctaTrial")}</Link>
            <Link href="/pricing" className="btn-secondary px-6 py-3 text-base">{t("ctaPricing")}</Link>
          </div>
          <p className="muted mt-3">{t("noCard")}</p>
        </section>
        <section className="grid gap-4 md:grid-cols-3">
          {features.map((n) => (
            <div key={n} className="card">
              <h3 className="h2">{t(`f${n}Title`)}</h3>
              <p className="mt-2 text-slate-600">{t(`f${n}Body`)}</p>
            </div>
          ))}
        </section>
      </main>
      <SiteFooter />
    </>
  );
}
