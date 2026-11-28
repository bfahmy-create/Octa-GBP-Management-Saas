"use client";
import { useState, useTransition } from "react";
import { useTranslations } from "next-intl";
import { syncNow } from "@/app/actions/app";

export function SyncButton({ label, primary = false }: { label?: string; primary?: boolean }) {
  const t = useTranslations("dashboard");
  const [pending, start] = useTransition();
  const [msg, setMsg] = useState<string | null>(null);
  return (
    <span className="inline-flex items-center gap-2">
      <button className={primary ? "btn-primary" : "btn-secondary"} disabled={pending} onClick={() => start(async () => { const r = await syncNow(); setMsg(t("synced", { count: r.newReviews })); })}>
        {pending ? "…" : label ?? t("syncNow")}
      </button>
      {msg && <span className="muted">{msg}</span>}
    </span>
  );
}
