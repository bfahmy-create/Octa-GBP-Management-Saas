export function Flash({ saved, error, created }: { saved?: string; error?: string; created?: string }) {
  if (error) return <p className="rounded-md bg-red-50 p-3 text-sm text-red-800">{error}</p>;
  if (created) return <p className="rounded-md bg-emerald-50 p-3 text-sm text-emerald-800">Client created.</p>;
  if (saved) return <p className="rounded-md bg-emerald-50 p-3 text-sm text-emerald-800">Saved.</p>;
  return null;
}

export const usd = (cents: number) => new Intl.NumberFormat("en", { style: "currency", currency: "USD", maximumFractionDigits: cents % 100 ? 2 : 0 }).format(cents / 100);
export const day = (d?: Date | null) => (d ? new Intl.DateTimeFormat("en", { dateStyle: "medium" }).format(d) : "—");
export const isoDay = (d?: Date | null) => (d ? d.toISOString().slice(0, 10) : "");
