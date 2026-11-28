// Small server-rendered SVG charts. Colours follow a fixed categorical order (never by rank);
// every chart has a legend, and every day has a native hover tooltip listing its values.

export const SERIES = ["#257de0", "#f47230", "#00b894", "#f2a600"] as const;

export interface Series {
  label: string;
  values: number[];
}

const W = 760;
const H = 220;
const PAD = { top: 12, right: 12, bottom: 26, left: 44 };

function niceMax(v: number) {
  if (v <= 0) return 1;
  const p = 10 ** Math.floor(Math.log10(v));
  return Math.ceil(v / p / (v / p > 5 ? 2 : 1)) * p * (v / p > 5 ? 2 : 1);
}

function Legend({ series }: { series: Series[] }) {
  if (series.length < 2) return null; // a single series is named by the chart title
  return (
    <div className="mb-2 flex flex-wrap gap-4 text-xs text-slate-600">
      {series.map((s, i) => (
        <span key={s.label} className="inline-flex items-center gap-1.5">
          <span className="inline-block h-2.5 w-2.5 rounded-sm" style={{ background: SERIES[i] }} />
          {s.label}
        </span>
      ))}
    </div>
  );
}

function Axes({ max, labels, plotW, plotH, fmtDate }: { max: number; labels: string[]; plotW: number; plotH: number; fmtDate: (d: string) => string }) {
  const ticks = [0, 0.5, 1].map((f) => Math.round(max * f));
  const every = Math.max(1, Math.ceil(labels.length / 6));
  return (
    <g fontSize="10" fill="#666">
      {ticks.map((t) => {
        const y = PAD.top + plotH - (t / max) * plotH;
        return (
          <g key={t}>
            <line x1={PAD.left} x2={PAD.left + plotW} y1={y} y2={y} stroke="#e5e7eb" strokeWidth={1} />
            <text x={PAD.left - 6} y={y + 3} textAnchor="end">{t.toLocaleString("en")}</text>
          </g>
        );
      })}
      {labels.map((d, i) =>
        i % every === 0 ? (
          <text key={d} x={PAD.left + ((i + 0.5) / labels.length) * plotW} y={H - 8} textAnchor="middle">{fmtDate(d)}</text>
        ) : null,
      )}
    </g>
  );
}

/** Stacked daily bars, e.g. Search vs Maps views. */
export function StackedBars({ dates, series, fmtDate, title }: { dates: string[]; series: Series[]; fmtDate: (d: string) => string; title: string }) {
  const plotW = W - PAD.left - PAD.right;
  const plotH = H - PAD.top - PAD.bottom;
  const totals = dates.map((_, i) => series.reduce((s, x) => s + x.values[i], 0));
  const max = niceMax(Math.max(...totals, 1));
  const slot = plotW / Math.max(1, dates.length);
  const barW = Math.max(1, Math.min(18, slot - 2));
  return (
    <figure>
      <Legend series={series} />
      <svg viewBox={`0 0 ${W} ${H}`} className="h-auto w-full" role="img" aria-label={title}>
        <Axes max={max} labels={dates} plotW={plotW} plotH={plotH} fmtDate={fmtDate} />
        {dates.map((d, i) => {
          let y = PAD.top + plotH;
          const x = PAD.left + i * slot + (slot - barW) / 2;
          return (
            <g key={d}>
              <title>{`${fmtDate(d)}\n${series.map((s) => `${s.label}: ${s.values[i].toLocaleString("en")}`).join("\n")}\nTotal: ${totals[i].toLocaleString("en")}`}</title>
              <rect x={PAD.left + i * slot} y={PAD.top} width={slot} height={plotH} fill="transparent" />
              {series.map((s, k) => {
                const h = (s.values[i] / max) * plotH;
                y -= h;
                // 1px surface gap between stacked segments
                return <rect key={s.label} x={x} y={y + (k > 0 ? 1 : 0)} width={barW} height={Math.max(0, h - (k > 0 ? 1 : 0))} fill={SERIES[k]} rx={k === series.length - 1 ? Math.min(2, barW / 2) : 0} />;
              })}
            </g>
          );
        })}
      </svg>
    </figure>
  );
}

/** Daily lines on one axis, e.g. calls, directions and website clicks. */
export function Lines({ dates, series, fmtDate, title }: { dates: string[]; series: Series[]; fmtDate: (d: string) => string; title: string }) {
  const plotW = W - PAD.left - PAD.right;
  const plotH = H - PAD.top - PAD.bottom;
  const max = niceMax(Math.max(...series.flatMap((s) => s.values), 1));
  const slot = plotW / Math.max(1, dates.length);
  const xAt = (i: number) => PAD.left + (i + 0.5) * slot;
  const yAt = (v: number) => PAD.top + plotH - (v / max) * plotH;
  return (
    <figure>
      <Legend series={series} />
      <svg viewBox={`0 0 ${W} ${H}`} className="h-auto w-full" role="img" aria-label={title}>
        <Axes max={max} labels={dates} plotW={plotW} plotH={plotH} fmtDate={fmtDate} />
        {series.map((s, k) => (
          <polyline key={s.label} fill="none" stroke={SERIES[k]} strokeWidth={2} strokeLinejoin="round" points={s.values.map((v, i) => `${xAt(i)},${yAt(v)}`).join(" ")} />
        ))}
        {dates.map((d, i) => (
          <g key={d}>
            <title>{`${fmtDate(d)}\n${series.map((s) => `${s.label}: ${s.values[i].toLocaleString("en")}`).join("\n")}`}</title>
            <rect x={PAD.left + i * slot} y={PAD.top} width={slot} height={plotH} fill="transparent" />
          </g>
        ))}
      </svg>
    </figure>
  );
}

/** Horizontal bars for a ranked list (hours, cities, sources). Single series, so no legend. */
export function BarList({ rows, max }: { rows: { label: string; value: number }[]; max?: number }) {
  const top = max ?? Math.max(1, ...rows.map((r) => r.value));
  return (
    <ul className="space-y-1.5 text-sm">
      {rows.map((r) => (
        <li key={r.label} className="grid grid-cols-[minmax(6rem,10rem)_1fr_3rem] items-center gap-2">
          <span className="truncate text-slate-600" dir="auto" title={r.label}>{r.label}</span>
          <span className="h-3 rounded-e bg-slate-100">
            <span className="block h-3 rounded-e" style={{ width: `${(r.value / top) * 100}%`, background: SERIES[0] }} />
          </span>
          <span className="text-end tabular-nums text-slate-700">{r.value.toLocaleString("en")}</span>
        </li>
      ))}
    </ul>
  );
}
