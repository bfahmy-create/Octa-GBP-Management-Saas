"use client";
import { useState } from "react";
import { DIETARY, type FoodMenu } from "@/lib/google/types";

interface Labels {
  menuName: string; menuLink: string; section: string; addSection: string; item: string; addItem: string; description: string;
  price: string; remove: string; addMenu: string; spicy: string; notSpicy: string; dietary: Record<string, string>; spice: Record<string, string>;
}
type Item = { name: string; description: string; price: string; dietary: string[]; spiciness: string };
type Section = { name: string; items: Item[] };
type Menu = { name: string; sourceUrl: string; sections: Section[] };

const emptyItem = (): Item => ({ name: "", description: "", price: "", dietary: [], spiciness: "" });

export function MenuEditor({ initial, currency, labels, disabled }: { initial: FoodMenu[]; currency: string; labels: Labels; disabled?: boolean }) {
  const [menus, setMenus] = useState<Menu[]>(() =>
    (initial.length ? initial : [{ name: "Menu", cuisines: [], sections: [] } as FoodMenu]).map((m) => ({
      name: m.name, sourceUrl: m.sourceUrl ?? "",
      sections: m.sections.map((s) => ({ name: s.name, items: s.items.map((i) => ({ name: i.name, description: i.description ?? "", price: i.price ? String(i.price.amount) : "", dietary: i.dietary, spiciness: i.spiciness ?? "" })) })),
    })),
  );
  const out: FoodMenu[] = menus.map((m) => ({
    name: m.name, sourceUrl: m.sourceUrl || undefined, cuisines: [],
    sections: m.sections.map((s) => ({ name: s.name, items: s.items.map((i) => ({ name: i.name, description: i.description || undefined, price: Number(i.price) > 0 ? { currency, amount: Number(i.price) } : undefined, dietary: i.dietary, spiciness: i.spiciness || undefined })) })),
  }));
  const upd = (mi: number, f: (m: Menu) => Menu) => setMenus(menus.map((m, k) => (k === mi ? f(m) : m)));
  const updSection = (mi: number, si: number, f: (s: Section) => Section) => upd(mi, (m) => ({ ...m, sections: m.sections.map((s, k) => (k === si ? f(s) : s)) }));
  const updItem = (mi: number, si: number, ii: number, p: Partial<Item>) => updSection(mi, si, (s) => ({ ...s, items: s.items.map((x, k) => (k === ii ? { ...x, ...p } : x)) }));

  return (
    <div className="space-y-4">
      <input type="hidden" name="menus" value={JSON.stringify(out)} />
      <input type="hidden" name="currency" value={currency} />
      {menus.map((m, mi) => (
        <div key={mi} className="space-y-3 rounded-xl border border-slate-200 p-4">
          <div className="grid gap-2 md:grid-cols-[1fr_1fr_auto]">
            <input aria-label={labels.menuName} placeholder={labels.menuName} dir="auto" value={m.name} disabled={disabled} onChange={(e) => upd(mi, (x) => ({ ...x, name: e.target.value }))} className="input font-semibold" />
            <input aria-label={labels.menuLink} placeholder={labels.menuLink} type="url" dir="ltr" value={m.sourceUrl} disabled={disabled} onChange={(e) => upd(mi, (x) => ({ ...x, sourceUrl: e.target.value }))} className="input" />
            {!disabled && menus.length > 1 && <button type="button" className="btn-ghost text-xs text-red-700" onClick={() => setMenus(menus.filter((_, k) => k !== mi))}>{labels.remove}</button>}
          </div>
          {m.sections.map((s, si) => (
            <div key={si} className="space-y-2 rounded-lg bg-slate-50 p-3">
              <div className="flex gap-2">
                <input aria-label={labels.section} placeholder={labels.section} dir="auto" value={s.name} disabled={disabled} onChange={(e) => updSection(mi, si, (x) => ({ ...x, name: e.target.value }))} className="input font-medium" />
                {!disabled && <button type="button" className="btn-ghost text-xs text-red-700" onClick={() => upd(mi, (x) => ({ ...x, sections: x.sections.filter((_, k) => k !== si) }))}>{labels.remove}</button>}
              </div>
              {s.items.map((it, ii) => (
                <div key={ii} className="space-y-2 rounded-lg border border-slate-200 bg-white p-2 text-sm">
                  <div className="grid gap-2 md:grid-cols-[1fr_1.5fr_8rem_auto]">
                    <input aria-label={labels.item} placeholder={labels.item} dir="auto" value={it.name} disabled={disabled} onChange={(e) => updItem(mi, si, ii, { name: e.target.value })} className="input" />
                    <input aria-label={labels.description} placeholder={labels.description} dir="auto" value={it.description} disabled={disabled} onChange={(e) => updItem(mi, si, ii, { description: e.target.value })} className="input" />
                    <span className="flex items-center gap-1" dir="ltr"><input aria-label={labels.price} placeholder={labels.price} type="number" min="0" step="0.01" value={it.price} disabled={disabled} onChange={(e) => updItem(mi, si, ii, { price: e.target.value })} className="input" /><span className="muted text-xs">{currency}</span></span>
                    {!disabled && <button type="button" className="btn-ghost text-xs text-red-700" onClick={() => updSection(mi, si, (x) => ({ ...x, items: x.items.filter((_, k) => k !== ii) }))}>{labels.remove}</button>}
                  </div>
                  <div className="flex flex-wrap items-center gap-3 text-xs">
                    {DIETARY.map((d) => (
                      <label key={d} className="flex items-center gap-1">
                        <input type="checkbox" checked={it.dietary.includes(d)} disabled={disabled} onChange={(e) => updItem(mi, si, ii, { dietary: e.target.checked ? [...it.dietary, d] : it.dietary.filter((x) => x !== d) })} />
                        {labels.dietary[d]}
                      </label>
                    ))}
                    <select aria-label={labels.spicy} value={it.spiciness} disabled={disabled} onChange={(e) => updItem(mi, si, ii, { spiciness: e.target.value })} className="input w-32 py-1 text-xs">
                      <option value="">{labels.notSpicy}</option>
                      {["MILD", "MEDIUM", "HOT"].map((x) => <option key={x} value={x}>{labels.spice[x]}</option>)}
                    </select>
                  </div>
                </div>
              ))}
              {!disabled && <button type="button" className="btn-ghost text-xs" onClick={() => updSection(mi, si, (x) => ({ ...x, items: [...x.items, emptyItem()] }))}>+ {labels.addItem}</button>}
            </div>
          ))}
          {!disabled && <button type="button" className="btn-secondary text-sm" onClick={() => upd(mi, (x) => ({ ...x, sections: [...x.sections, { name: "", items: [emptyItem()] }] }))}>+ {labels.addSection}</button>}
        </div>
      ))}
      {!disabled && <button type="button" className="btn-ghost text-sm" onClick={() => setMenus([...menus, { name: "", sourceUrl: "", sections: [] }])}>+ {labels.addMenu}</button>}
    </div>
  );
}
