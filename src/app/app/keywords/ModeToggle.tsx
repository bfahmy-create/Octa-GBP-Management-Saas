"use client";
import { useTransition } from "react";
import { useTranslations } from "next-intl";
import { setKeywordMode, suggestKeywords } from "@/app/actions/app";

export function KeywordMode({ locationId, mode }: { locationId: string; mode: "AI" | "MANUAL" }) {
  const t = useTranslations("keywords");
  const [pending, start] = useTransition();
  return (
    <div className="flex flex-wrap items-center gap-4 text-sm">
      <span className="font-medium">{t("mode")}:</span>
      <label className="flex items-center gap-2"><input type="checkbox" checked={mode === "AI"} disabled={pending} onChange={(e) => start(() => setKeywordMode(locationId, e.target.checked ? "AI" : "MANUAL"))} /> {t("useAi")}</label>
      <label className="flex items-center gap-2"><input type="checkbox" checked={mode === "MANUAL"} disabled={pending} onChange={(e) => start(() => setKeywordMode(locationId, e.target.checked ? "MANUAL" : "AI"))} /> {t("manual")}</label>
      {mode === "AI" && <button type="button" className="btn-secondary" disabled={pending} onClick={() => start(() => suggestKeywords(locationId))}>✨ {pending ? "…" : t("suggest")}</button>}
    </div>
  );
}
