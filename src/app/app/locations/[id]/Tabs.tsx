"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";

export function Tabs({ base, tabs }: { base: string; tabs: { href: string; label: string; badge?: string }[] }) {
  const path = usePathname();
  return (
    <nav className="flex gap-1 overflow-x-auto border-b border-slate-200" aria-label="Profile sections">
      {tabs.map((t) => {
        const href = `${base}${t.href}`;
        const active = t.href ? path.startsWith(href) : path === base;
        return (
          <Link
            key={t.href}
            href={href}
            aria-current={active ? "page" : undefined}
            className={`-mb-px whitespace-nowrap border-b-2 px-3 py-2 text-sm font-medium ${active ? "border-indigo-600 text-indigo-700" : "border-transparent text-slate-600 hover:text-slate-900"}`}
          >
            {t.label}
            {t.badge && <span className="ms-1.5 rounded-full bg-amber-100 px-1.5 text-xs text-amber-800">{t.badge}</span>}
          </Link>
        );
      })}
    </nav>
  );
}
