import type { Metadata } from "next";
import { NextIntlClientProvider } from "next-intl";
import { getLocale } from "next-intl/server";
import { dirFor } from "@/i18n/config";
import "./globals.css";

export const metadata: Metadata = {
  title: "OctaPlaces: Google Business Profile command center",
  description: "Manage reviews, AI replies, posts, keywords and profile scores for every Google Business Profile you run.",
};

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const locale = await getLocale();
  return (
    <html lang={locale} dir={dirFor(locale)}>
      <body className="min-h-screen antialiased">
        <NextIntlClientProvider>{children}</NextIntlClientProvider>
      </body>
    </html>
  );
}
