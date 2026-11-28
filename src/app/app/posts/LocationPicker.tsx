"use client";
import { useMemo, useState } from "react";
import { useTranslations } from "next-intl";

type Loc = { id: string; title: string; city: string | null; groupId: string | null; timeZone: string };

/** Tick one, several or all branches; quick filters by group and city. */
export function LocationPicker({ locations, groups }: { locations: Loc[]; groups: { id: string; name: string }[] }) {
  const t = useTranslations();
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [group, setGroup] = useState("");
  const [city, setCity] = useState("");
  const cities = useMemo(() => [...new Set(locations.map((l) => l.city).filter(Boolean))] as string[], [locations]);
  const visible = locations.filter((l) => (!group || l.groupId === group) && (!city || l.city === city));
  const allVisibleSelected = visible.length > 0 && visible.every((l) => selected.has(l.id));

  const toggle = (id: string) => setSelected((s) => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n; });
  const toggleVisible = () => setSelected((s) => { const n = new Set(s); visible.forEach((l) => (allVisibleSelected ? n.delete(l.id) : n.add(l.id))); return n; });

  return (
    <fieldset className="space-y-2">
      <legend className="label">{t("posts.chooseLocations")}</legend>
      <div className="flex flex-wrap items-center gap-2">
        <label className="flex items-center gap-2 rounded-lg border border-slate-300 px-3 py-2 text-sm font-medium">
          <input type="checkbox" checked={allVisibleSelected} onChange={toggleVisible} /> {t("common.selectAll")}
        </label>
        <select className="input w-44" value={group} onChange={(e) => setGroup(e.target.value)} aria-label={t("posts.filterGroup")}>
          <option value="">{t("posts.filterGroup")}</option>
          {groups.map((g) => <option key={g.id} value={g.id}>{g.name}</option>)}
        </select>
        <select className="input w-44" value={city} onChange={(e) => setCity(e.target.value)} aria-label={t("posts.filterCity")}>
          <option value="">{t("posts.filterCity")}</option>
          {cities.map((c) => <option key={c}>{c}</option>)}
        </select>
        <button type="button" className="btn-ghost" onClick={() => setSelected(new Set())}>{t("common.clear")}</button>
        <span className="muted ms-auto">{t("posts.selected", { count: selected.size, total: locations.length })}</span>
      </div>
      <div className="grid max-h-64 gap-1 overflow-y-auto rounded-lg border border-slate-200 p-2 md:grid-cols-2">
        {visible.map((l) => (
          <label key={l.id} className="flex items-center gap-2 rounded px-2 py-1 text-sm hover:bg-slate-50">
            <input type="checkbox" checked={selected.has(l.id)} onChange={() => toggle(l.id)} />
            <span className="truncate">{l.title}</span>
            <span className="muted ms-auto whitespace-nowrap text-xs">{l.timeZone}</span>
          </label>
        ))}
      </div>
      {[...selected].map((id) => <input key={id} type="hidden" name="locationIds" value={id} />)}
    </fieldset>
  );
}
