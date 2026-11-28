"use client";
import { useEffect, useRef, useState } from "react";

/** Debounced async search used by the category and service-area pickers. */
export function useSearch<T>(search: (q: string) => Promise<T[]>, delay = 250) {
  const [q, setQ] = useState("");
  const [results, setResults] = useState<T[]>([]);
  const [loading, setLoading] = useState(false);
  const seq = useRef(0);
  useEffect(() => {
    const query = q.trim();
    if (query.length < 2) {
      setResults([]);
      return;
    }
    const n = ++seq.current;
    setLoading(true);
    const timer = setTimeout(() => {
      search(query)
        .then((r) => { if (n === seq.current) setResults(r); })
        .catch(() => { if (n === seq.current) setResults([]); })
        .finally(() => { if (n === seq.current) setLoading(false); });
    }, delay);
    return () => clearTimeout(timer);
  }, [q, search, delay]);
  return { q, setQ, results, loading, clear: () => { setQ(""); setResults([]); } };
}
