import Link from "next/link";
import type { Metadata } from "next";
import { requirePlatformAdmin } from "@/lib/auth/admin";
import { Logo } from "@/components/Logo";

export const metadata: Metadata = { title: "Admin | OctaPlaces", robots: { index: false } };

const NAV = [
  { href: "/admin", label: "Overview" },
  { href: "/admin/clients", label: "Clients" },
  { href: "/admin/pricing", label: "Pricing & trial" },
  { href: "/admin/activity", label: "Activity log" },
];

// The owner's back office. English only and always left-to-right.
export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  const admin = await requirePlatformAdmin();
  return (
    <div dir="ltr" lang="en" className="flex min-h-screen text-left">
      <aside className="w-56 shrink-0 border-e border-slate-200 bg-slate-900 p-4 text-slate-100">
        <Link href="/admin" className="block"><Logo className="text-lg text-white" /></Link>
        <p className="mt-1 text-xs uppercase tracking-wide text-amber-300">Owner admin</p>
        <nav className="mt-6 space-y-1">
          {NAV.map((n) => (
            <Link key={n.href} href={n.href} className="block rounded-md px-3 py-2 text-sm hover:bg-slate-800">{n.label}</Link>
          ))}
        </nav>
        <div className="mt-8 border-t border-slate-700 pt-4 text-xs text-slate-400">
          <p>{admin.email}</p>
          <Link href="/app" className="mt-2 block text-slate-200 hover:underline">← Back to the app</Link>
        </div>
      </aside>
      <main className="min-w-0 flex-1 p-8">{children}</main>
    </div>
  );
}
