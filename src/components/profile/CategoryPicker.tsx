"use client";
import { useState } from "react";
import type { Category } from "@/lib/google/types";
import { useSearch } from "./useSearch";

interface Labels {
  primary: string; additional: string; search: string; makePrimary: string; add: string; remove: string; none: string; max: string; searching: string;
}

export function CategoryPicker({ initial, search, labels, disabled }: { initial: { primary?: Category; additional: Category[] }; search: (q: string) => Promise<Category[]>; labels: Labels; disabled?: boolean }) {
  const [primary, setPrimary] = useState<Category | undefined>(initial.primary);
  const [additional, setAdditional] = useState<Category[]>(initial.additional);
  const s = useSearch(search);
  const taken = new Set([primary?.id, ...additional.map((c) => c.id)]);

  return (
    <div className="space-y-2">
      <input type="hidden" name="categories" value={JSON.stringify({ primary, additional })} />
      <div className="flex flex-wrap items-center gap-2 text-sm">
        <span className="label m-0">{labels.primary}:</span>
        {primary ? <span className="badge bg-indigo-100 font-semibold text-indigo-800">{primary.name}</span> : <span className="muted">{labels.none}</span>}
      </div>
      <div className="flex flex-wrap items-center gap-2 text-sm">
        <span className="label m-0">{labels.additional}:</span>
        {additional.length === 0 && <span className="muted">{labels.none}</span>}
        {additional.map((c) => (
          <span key={c.id} className="badge flex items-center gap-1 bg-slate-100">
            {c.name}
            {!disabled && (
              <button type="button" aria-label={`${labels.remove} ${c.name}`} className="text-slate-500 hover:text-red-700" onClick={() => setAdditional(additional.filter((x) => x.id !== c.id))}>×</button>
            )}
          </span>
        ))}
      </div>
      {!disabled && (
        <div className="relative max-w-md">
          <input value={s.q} onChange={(e) => s.setQ(e.target.value)} placeholder={labels.search} className="input" aria-label={labels.search} />
          {s.loading && <p className="muted mt-1 text-xs">{labels.searching}</p>}
          {s.results.length > 0 && (
            <ul className="absolute z-10 mt-1 max-h-64 w-full overflow-auto rounded-lg border border-slate-200 bg-white shadow-lg">
              {s.results.filter((c) => !taken.has(c.id)).map((c) => (
                <li key={c.id} className="flex items-center justify-between gap-2 px-3 py-2 text-sm hover:bg-slate-50">
                  <span>{c.name}</span>
                  <span className="flex gap-1">
                    <button type="button" className="btn-ghost px-2 py-0.5 text-xs" onClick={() => { if (primary) setAdditional([primary, ...additional].slice(0, 9)); setPrimary(c); s.clear(); }}>{labels.makePrimary}</button>
                    <button type="button" className="btn-secondary px-2 py-0.5 text-xs" disabled={additional.length >= 9} title={additional.length >= 9 ? labels.max : undefined} onClick={() => { setAdditional([...additional, c]); s.clear(); }}>{labels.add}</button>
                  </span>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}
