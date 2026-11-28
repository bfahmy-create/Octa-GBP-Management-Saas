"use client";
import { useTransition } from "react";
import { setLocationGroup, setLocationManaged } from "@/app/actions/app";

export function ManagedToggle({ id, managed, disabled }: { id: string; managed: boolean; disabled?: boolean }) {
  const [pending, start] = useTransition();
  return <input type="checkbox" className="h-4 w-4 accent-indigo-600" checked={managed} disabled={disabled || pending} onChange={(e) => start(() => setLocationManaged(id, e.target.checked))} />;
}

export function GroupSelect({ id, groupId, groups, disabled }: { id: string; groupId: string | null; groups: { id: string; name: string }[]; disabled?: boolean }) {
  const [pending, start] = useTransition();
  return (
    <select className="rounded border border-slate-300 px-2 py-1 text-sm" value={groupId ?? ""} disabled={disabled || pending} onChange={(e) => start(() => setLocationGroup(id, e.target.value || null))}>
      <option value="">–</option>
      {groups.map((g) => <option key={g.id} value={g.id}>{g.name}</option>)}
    </select>
  );
}
