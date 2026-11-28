"use client";
import Link from "next/link";
import { useActionState, useEffect, useState } from "react";
import { useTranslations } from "next-intl";
import { signupAction } from "@/app/actions/auth";
import { SUPPORTED_CURRENCIES, currencyForCountry } from "@/lib/billing/currency";

function guessCountry(tz: string, lang: string): string | undefined {
  const byTz: Record<string, string> = { "Asia/Dubai": "AE", "Asia/Riyadh": "SA", "Africa/Cairo": "EG", "Europe/London": "GB", "Asia/Qatar": "QA", "Asia/Kuwait": "KW", "Europe/Istanbul": "TR", "Asia/Kolkata": "IN", "Asia/Tokyo": "JP" };
  return byTz[tz] ?? lang.split("-")[1];
}

export default function SignupPage() {
  const t = useTranslations("auth");
  const tc = useTranslations("common");
  const [state, action, pending] = useActionState(signupAction, undefined);
  const [tz, setTz] = useState("UTC");
  const [currency, setCurrency] = useState("USD");
  useEffect(() => {
    const zone = Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC";
    setTz(zone);
    setCurrency(currencyForCountry(guessCountry(zone, navigator.language)));
  }, []);
  const zones = typeof Intl.supportedValuesOf === "function" ? Intl.supportedValuesOf("timeZone") : [tz];

  return (
    <form action={action} className="space-y-4">
      <h1 className="h1">{t("signupTitle")}</h1>
      {state?.error && <p className="rounded-md bg-red-50 p-2 text-sm text-red-700">{state.error === "emailTaken" ? t("emailTaken") : t("invalid")}</p>}
      <div><label className="label" htmlFor="name">{t("name")}</label><input id="name" name="name" required className="input" autoComplete="name" /></div>
      <div><label className="label" htmlFor="email">{t("email")}</label><input id="email" name="email" type="email" required className="input" autoComplete="email" /></div>
      <div><label className="label" htmlFor="password">{t("password")}</label><input id="password" name="password" type="password" minLength={8} required className="input" autoComplete="new-password" /><p className="muted mt-1">{t("passwordHint")}</p></div>
      <div><label className="label" htmlFor="company">{t("company")}</label><input id="company" name="company" required className="input" /></div>
      <fieldset>
        <legend className="label">{t("accountType")}</legend>
        <div className="flex gap-4 text-sm">
          <label className="flex items-center gap-2"><input type="radio" name="accountType" value="single" defaultChecked /> {t("single")}</label>
          <label className="flex items-center gap-2"><input type="radio" name="accountType" value="agency" /> {t("agency")}</label>
        </div>
      </fieldset>
      <div className="grid grid-cols-2 gap-3">
        <div><label className="label" htmlFor="currency">{tc("currency")}</label>
          <select id="currency" name="currency" className="input" value={currency} onChange={(e) => setCurrency(e.target.value)}>{SUPPORTED_CURRENCIES.map((c) => <option key={c}>{c}</option>)}</select></div>
        <div><label className="label" htmlFor="timeZone">{tc("timeZone")}</label>
          <select id="timeZone" name="timeZone" className="input" value={tz} onChange={(e) => setTz(e.target.value)}>{zones.map((z) => <option key={z}>{z}</option>)}</select></div>
      </div>
      <button className="btn-primary w-full" disabled={pending}>{t("signup")}</button>
      <p className="muted text-center">{t("terms")}</p>
      <p className="muted text-center">{t("haveAccount")} <Link className="text-indigo-600" href="/login">{t("login")}</Link></p>
    </form>
  );
}
