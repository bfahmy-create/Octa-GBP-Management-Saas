import { getCatalog } from "@/lib/billing/catalog";
import { CURRENCIES } from "@/lib/billing/currency";
import { createClientAction } from "@/app/actions/admin";
import { Flash } from "../../Flash";

export default async function NewClientPage({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  const sp = await searchParams;
  const { trial } = await getCatalog();
  return (
    <div className="max-w-2xl space-y-6">
      <h1 className="h1">Add client</h1>
      <p className="muted">
        Creates the client&apos;s workspace with your chosen plan. If the owner already has an OctaPlaces login they are added straight away;
        otherwise you get an invite link to send them, valid for 30 days.
      </p>
      <Flash {...sp} />
      <form action={createClientAction} className="card grid gap-4 sm:grid-cols-2">
        <div className="sm:col-span-2"><label className="label" htmlFor="company">Business or agency name</label><input id="company" name="company" required className="input" /></div>
        <div><label className="label" htmlFor="ownerName">Owner name</label><input id="ownerName" name="ownerName" className="input" /></div>
        <div><label className="label" htmlFor="ownerEmail">Owner email</label><input id="ownerEmail" name="ownerEmail" type="email" required className="input" /></div>
        <label className="flex items-center gap-2 sm:col-span-2"><input type="checkbox" name="isAgency" /> This client is an agency (can use the Agency plan and manage client profiles)</label>
        <div><label className="label" htmlFor="plan">Plan</label>
          <select id="plan" name="plan" defaultValue={trial.plan} className="input"><option>SOLO</option><option>GROWTH</option><option>AGENCY</option></select></div>
        <div><label className="label" htmlFor="status">Start as</label>
          <select id="status" name="status" defaultValue="TRIALING" className="input"><option value="TRIALING">Free trial</option><option value="ACTIVE">Paying (active)</option></select></div>
        <div><label className="label" htmlFor="trialDays">Trial days (if on trial)</label><input id="trialDays" name="trialDays" type="number" min={0} max={365} defaultValue={trial.days} className="input" /></div>
        <div><label className="label" htmlFor="locations">Billed locations</label><input id="locations" name="locations" type="number" min={0} defaultValue={1} className="input" /></div>
        <div><label className="label" htmlFor="interval">Billing</label>
          <select id="interval" name="interval" className="input"><option value="MONTH">Monthly</option><option value="YEAR">Yearly</option></select></div>
        <div><label className="label" htmlFor="currency">Currency</label>
          <select id="currency" name="currency" defaultValue="USD" className="input">{Object.keys(CURRENCIES).map((c) => <option key={c}>{c}</option>)}</select></div>
        <div><label className="label" htmlFor="locale">Language</label>
          <select id="locale" name="locale" className="input"><option value="en">English</option><option value="ar">العربية</option><option value="fr">Français</option><option value="es">Español</option></select></div>
        <div><label className="label" htmlFor="timeZone">Time zone</label><input id="timeZone" name="timeZone" defaultValue="Asia/Dubai" className="input" /></div>
        <div className="sm:col-span-2"><button className="btn-primary">Create client</button></div>
      </form>
    </div>
  );
}
