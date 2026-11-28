/** Success or error banner driven by ?saved= / ?error= query values. */
export function Flash({ ok, error }: { ok?: string | null; error?: string | null }) {
  if (error) return <p role="alert" className="rounded-md bg-red-50 p-3 text-red-800">{error}</p>;
  if (ok) return <p role="status" className="rounded-md bg-emerald-50 p-3 text-emerald-800">{ok}</p>;
  return null;
}
