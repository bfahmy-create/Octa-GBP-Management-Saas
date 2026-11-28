export function Stars({ rating }: { rating: number | null }) {
  if (!rating) return null;
  return <span className="text-amber-500" aria-label={`${rating} stars`}>{"★".repeat(rating)}<span className="text-slate-300">{"★".repeat(5 - rating)}</span></span>;
}
