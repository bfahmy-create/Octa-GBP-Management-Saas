import { getCatalog } from "@/lib/billing/catalog";
import { PLAN_CODES, quote } from "@/lib/billing/plans";
import { resetPricingAction, savePricingAction } from "@/app/actions/admin";
import { Flash, usd } from "../Flash";

const SAMPLE_LOCATIONS = [1, 3, 5, 10, 25, 50, 100, 250];
const dollars = (cents: number) => String(cents / 100);

export default async function PricingAdmin({ searchParams }: { searchParams: Promise<{ saved?: string; error?: string }> }) {
  const sp = await searchParams;
  const catalog = await getCatalog();

  return (
    <div className="max-w-5xl space-y-6">
      <h1 className="h1">Pricing &amp; trial</h1>
      <p className="muted">
        Prices are in US dollars per location per month; other currencies are converted on the pricing page. Changes apply right away to
        the public pricing page, new checkouts and new trials. Existing paying clients keep their plan until you change it on their page.
      </p>
      <Flash {...sp} />

      <form action={savePricingAction} className="space-y-6">
        <div className="grid gap-4 lg:grid-cols-3">
          {PLAN_CODES.map((code) => {
            const p = catalog.plans[code];
            const flat = p.flatCents !== undefined && p.flatCents !== null;
            const rows = [...p.bands, ...Array.from({ length: Math.max(0, 4 - p.bands.length) }, () => ({ upTo: null, unitCents: NaN }))];
            return (
              <section key={code} className="card space-y-3">
                <div className="flex items-center justify-between">
                  <h2 className="h2">{code[0] + code.slice(1).toLowerCase()}</h2>
                  {p.agencyOnly && <span className="badge bg-amber-50 text-amber-800">Agencies only</span>}
                </div>
                {flat ? (
                  <div><label className="label" htmlFor={`${code}.flat`}>Flat price per month ($)</label>
                    <input id={`${code}.flat`} name={`${code}.flat`} type="number" step="0.01" min={0} defaultValue={dollars(p.flatCents!)} className="input" /></div>
                ) : (
                  <div className="space-y-2">
                    <p className="label">Price per location ($/month)</p>
                    <p className="muted text-xs">Graduated: locations up to each limit pay that row&apos;s price. Leave &quot;up to&quot; empty on the last row (covers all above). Empty price rows are ignored.</p>
                    {rows.map((b, i) => (
                      <div key={i} className="flex items-center gap-2 text-sm">
                        <span className="w-14 text-slate-500">Up to</span>
                        <input name={`${code}.band.${i}.upTo`} type="number" min={1} defaultValue={b.upTo ?? ""} placeholder="∞" className="input w-20" />
                        <span className="text-slate-500">$</span>
                        <input name={`${code}.band.${i}.price`} type="number" step="0.01" min={0} defaultValue={Number.isNaN(b.unitCents) ? "" : dollars(b.unitCents)} className="input w-24" />
                      </div>
                    ))}
                  </div>
                )}
                <div className="grid grid-cols-2 gap-2">
                  <div><label className="label" htmlFor={`${code}.min`}>Min. locations</label><input id={`${code}.min`} name={`${code}.min`} type="number" min={1} defaultValue={p.minLocations} className="input" /></div>
                  <div><label className="label" htmlFor={`${code}.max`}>Max. locations</label><input id={`${code}.max`} name={`${code}.max`} type="number" min={1} defaultValue={p.maxLocations ?? ""} placeholder="No limit" className="input" /></div>
                </div>
                <div><label className="label" htmlFor={`${code}.ai`}>AI replies per month</label><input id={`${code}.ai`} name={`${code}.ai`} type="number" min={0} defaultValue={p.aiRepliesPerMonth ?? ""} placeholder="Unlimited" className="input" /></div>
              </section>
            );
          })}
        </div>

        <section className="card grid gap-4 sm:grid-cols-4">
          <div><label className="label" htmlFor="annualMonthsCharged">Yearly billing charges (months)</label>
            <input id="annualMonthsCharged" name="annualMonthsCharged" type="number" min={1} max={12} defaultValue={catalog.annualMonthsCharged} className="input" />
            <p className="muted text-xs">10 = 2 months free</p></div>
          <div><label className="label" htmlFor="trial.days">Free trial length (days)</label>
            <input id="trial.days" name="trial.days" type="number" min={0} max={90} defaultValue={catalog.trial.days} className="input" /></div>
          <div><label className="label" htmlFor="trial.plan">Trial gets features of</label>
            <select id="trial.plan" name="trial.plan" defaultValue={catalog.trial.plan} className="input">{PLAN_CODES.map((c) => <option key={c}>{c}</option>)}</select></div>
          <div><label className="label" htmlFor="trial.maxLocations">Trial location limit</label>
            <input id="trial.maxLocations" name="trial.maxLocations" type="number" min={1} defaultValue={catalog.trial.maxLocations} className="input" /></div>
        </section>

        <div className="flex gap-3">
          <button className="btn-primary">Save pricing</button>
          <button formAction={resetPricingAction} className="btn-ghost">Reset to defaults</button>
        </div>
      </form>

      <section className="card overflow-x-auto p-0">
        <h2 className="h2 p-5 pb-0">What clients pay per month (USD, saved prices)</h2>
        <table className="table">
          <thead><tr><th>Locations</th>{PLAN_CODES.map((c) => <th key={c}>{c}</th>)}</tr></thead>
          <tbody>
            {SAMPLE_LOCATIONS.map((n) => (
              <tr key={n}>
                <td>{n}</td>
                {PLAN_CODES.map((c) => {
                  const q = quote(c, n, "MONTH", catalog);
                  return <td key={c} className={q.withinLimits ? "" : "text-slate-300"}>{q.withinLimits ? `${usd(q.monthlyCentsUsd)} (${usd(q.effectivePerLocationCentsUsd)}/loc)` : "not allowed"}</td>;
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </section>
    </div>
  );
}
