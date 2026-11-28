"use client";
import { useState } from "react";
import { useSearch } from "./useSearch";

type Place = { placeId: string; placeName: string };

/** Adds new service areas; existing ones are rendered by the page with remove checkboxes. */
export function ServiceAreaPicker({ search, existingIds, labels, max = 20 }: { search: (q: string) => Promise<Place[]>; existingIds: string[]; labels: { search: string; add: string; remove: string; searching: string; noResults: string }; max?: number }) {
  const [added, setAdded] = useState<Place[]>([]);
  const s = useSearch(search);
  const taken = new Set([...existingIds, ...added.map((p) => p.placeId)]);
  const full = existingIds.length + added.length >= max;
  return (
    <div className="space-y-2">
      <input type="hidden" name="areas.new" value={JSON.stringify(added)} />
      {added.length > 0 && (
        <ul className="flex flex-wrap gap-2 text-sm">
          {added.map((p) => (
            <li key={p.placeId} className="badge flex items-center gap-1 bg-emerald-50 text-emerald-800">
              {p.placeName}
              <button type="button" aria-label={`${labels.remove} ${p.placeName}`} onClick={() => setAdded(added.filter((x) => x.placeId !== p.placeId))}>×</button>
            </li>
          ))}
        </ul>
      )}
      {!full && (
        <div className="relative max-w-md">
          <input value={s.q} onChange={(e) => s.setQ(e.target.value)} placeholder={labels.search} aria-label={labels.search} className="input" />
          {s.loading && <p className="muted mt-1 text-xs">{labels.searching}</p>}
          {!s.loading && s.q.trim().length >= 2 && s.results.length === 0 && <p className="muted mt-1 text-xs">{labels.noResults}</p>}
          {s.results.length > 0 && (
            <ul className="absolute z-10 mt-1 max-h-64 w-full overflow-auto rounded-lg border border-slate-200 bg-white shadow-lg">
              {s.results.filter((p) => !taken.has(p.placeId)).map((p) => (
                <li key={p.placeId}>
                  <button type="button" className="w-full px-3 py-2 text-start text-sm hover:bg-slate-50" onClick={() => { setAdded([...added, p]); s.clear(); }}>
                    + {p.placeName}
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}
