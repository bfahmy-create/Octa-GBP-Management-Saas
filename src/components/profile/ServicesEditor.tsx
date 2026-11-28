"use client";
import { useState } from "react";
import type { ServiceItem } from "@/lib/google/types";

interface Labels {
  offered: string; offeredHelp: string; custom: string; customHelp: string; name: string; description: string; price: string;
  category: string; addCustom: string; remove: string; none: string;
}
type Row = { name: string; description: string; price: string; categoryId: string };
type Pick = { on: boolean; description: string; price: string };

export function ServicesEditor({ offered, categories, initial, currency, labels, disabled }: {
  offered: { id: string; name: string; category: string }[];
  categories: { id: string; name: string }[];
  initial: ServiceItem[];
  currency: string;
  labels: Labels;
  disabled?: boolean;
}) {
  const [picks, setPicks] = useState<Record<string, Pick>>(() =>
    Object.fromEntries(offered.map((o) => {
      const i = initial.find((x) => x.serviceTypeId === o.id);
      return [o.id, { on: Boolean(i), description: i?.description ?? "", price: i?.price ? String(i.price.amount) : "" }];
    })),
  );
  // Structured services Google no longer offers for these categories are kept as they are.
  const orphans = initial.filter((i) => i.serviceTypeId && !offered.some((o) => o.id === i.serviceTypeId));
  const [rows, setRows] = useState<Row[]>(() =>
    initial.filter((i) => !i.serviceTypeId).map((i) => ({ name: i.name, description: i.description ?? "", price: i.price ? String(i.price.amount) : "", categoryId: i.categoryId ?? categories[0]?.id ?? "" })),
  );
  const price = (p: string) => (Number(p) > 0 ? { currency, amount: Number(p) } : undefined);
  const items: ServiceItem[] = [
    ...offered.filter((o) => picks[o.id]?.on).map((o) => ({ serviceTypeId: o.id, name: o.name, description: picks[o.id].description || undefined, price: price(picks[o.id].price) })),
    ...orphans,
    ...rows.filter((r) => r.name.trim()).map((r) => ({ categoryId: r.categoryId, name: r.name.trim(), description: r.description || undefined, price: price(r.price) })),
  ];
  const setPick = (id: string, p: Partial<Pick>) => setPicks({ ...picks, [id]: { ...picks[id], ...p } });
  const setRow = (i: number, r: Partial<Row>) => setRows(rows.map((x, k) => (k === i ? { ...x, ...r } : x)));

  return (
    <div className="space-y-6">
      <input type="hidden" name="services" value={JSON.stringify(items)} />
      <input type="hidden" name="currency" value={currency} />
      <section className="card space-y-3">
        <h2 className="h2">{labels.offered}</h2>
        <p className="muted text-xs">{labels.offeredHelp}</p>
        {offered.length === 0 && <p className="muted text-sm">{labels.none}</p>}
        <ul className="space-y-2">
          {offered.map((o) => (
            <li key={o.id} className="grid items-center gap-2 rounded-lg border border-slate-100 px-3 py-2 text-sm md:grid-cols-[1fr_1.4fr_8rem]">
              <label className="flex items-center gap-2 font-medium">
                <input type="checkbox" checked={picks[o.id]?.on ?? false} disabled={disabled} onChange={(e) => setPick(o.id, { on: e.target.checked })} />
                {o.name} <span className="muted text-xs font-normal">{o.category}</span>
              </label>
              <input aria-label={`${o.name} ${labels.description}`} placeholder={labels.description} dir="auto" maxLength={300} disabled={disabled || !picks[o.id]?.on} value={picks[o.id]?.description ?? ""} onChange={(e) => setPick(o.id, { description: e.target.value })} className="input" />
              <span className="flex items-center gap-1" dir="ltr">
                <input aria-label={`${o.name} ${labels.price}`} placeholder={labels.price} type="number" min="0" step="0.01" disabled={disabled || !picks[o.id]?.on} value={picks[o.id]?.price ?? ""} onChange={(e) => setPick(o.id, { price: e.target.value })} className="input" />
                <span className="muted text-xs">{currency}</span>
              </span>
            </li>
          ))}
        </ul>
      </section>
      <section className="card space-y-3">
        <h2 className="h2">{labels.custom}</h2>
        <p className="muted text-xs">{labels.customHelp}</p>
        {rows.map((r, i) => (
          <div key={i} className="grid items-center gap-2 rounded-lg border border-slate-100 p-3 text-sm md:grid-cols-[1fr_1.4fr_8rem_10rem_auto]">
            <input aria-label={labels.name} placeholder={labels.name} dir="auto" maxLength={140} value={r.name} disabled={disabled} onChange={(e) => setRow(i, { name: e.target.value })} className="input" />
            <input aria-label={labels.description} placeholder={labels.description} dir="auto" maxLength={300} value={r.description} disabled={disabled} onChange={(e) => setRow(i, { description: e.target.value })} className="input" />
            <span className="flex items-center gap-1" dir="ltr"><input aria-label={labels.price} placeholder={labels.price} type="number" min="0" step="0.01" value={r.price} disabled={disabled} onChange={(e) => setRow(i, { price: e.target.value })} className="input" /><span className="muted text-xs">{currency}</span></span>
            <select aria-label={labels.category} value={r.categoryId} disabled={disabled} onChange={(e) => setRow(i, { categoryId: e.target.value })} className="input">
              {categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </select>
            {!disabled && <button type="button" className="btn-ghost px-2 py-1 text-xs text-red-700" onClick={() => setRows(rows.filter((_, k) => k !== i))}>{labels.remove}</button>}
          </div>
        ))}
        {!disabled && categories.length > 0 && (
          <button type="button" className="btn-secondary" onClick={() => setRows([...rows, { name: "", description: "", price: "", categoryId: categories[0].id }])}>+ {labels.addCustom}</button>
        )}
      </section>
    </div>
  );
}
