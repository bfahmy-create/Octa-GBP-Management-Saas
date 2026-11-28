"use client";
import { useLocale } from "next-intl";
import { useTransition } from "react";
import { LOCALES, LOCALE_NAMES } from "@/i18n/config";
import { setLocale } from "@/app/actions/locale";

export function LocaleSwitcher({ className = "" }: { className?: string }) {
  const locale = useLocale();
  const [pending, start] = useTransition();
  return (
    <select
      aria-label="Language"
      className={`rounded-md border border-slate-300 bg-white px-2 py-1 text-sm ${className}`}
      value={locale}
      disabled={pending}
      onChange={(e) => start(() => setLocale(e.target.value))}
    >
      {LOCALES.map((l) => (
        <option key={l} value={l}>{LOCALE_NAMES[l]}</option>
      ))}
    </select>
  );
}
