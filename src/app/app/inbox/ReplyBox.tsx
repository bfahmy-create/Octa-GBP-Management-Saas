"use client";
import { useState, useTransition } from "react";
import { useTranslations } from "next-intl";
import { draftAiReply, presetReply, replyAction } from "@/app/actions/app";

export function ReplyBox({ id, initial, isDraft }: { id: string; initial: string; isDraft: boolean }) {
  const t = useTranslations("inbox");
  const tc = useTranslations("common");
  const [text, setText] = useState(initial);
  const [pending, start] = useTransition();
  return (
    <div className="mt-3 space-y-2">
      <textarea dir="auto" className="input min-h-24" value={text} onChange={(e) => setText(e.target.value)} />
      <div className="flex flex-wrap gap-2">
        <button className="btn-primary" disabled={pending || !text.trim()} onClick={() => start(() => replyAction(id, text))}>{isDraft ? tc("approve") : tc("send")}</button>
        <button className="btn-secondary" disabled={pending} onClick={() => start(async () => setText(await draftAiReply(id)))}>✨ {t("aiDraft")}</button>
        <button className="btn-secondary" disabled={pending} onClick={() => start(async () => setText(await presetReply(id)))}>{t("usePreset")}</button>
      </div>
    </div>
  );
}
