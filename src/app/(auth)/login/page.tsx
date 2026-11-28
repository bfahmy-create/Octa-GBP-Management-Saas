"use client";
import Link from "next/link";
import { useActionState } from "react";
import { useTranslations } from "next-intl";
import { loginAction } from "@/app/actions/auth";

export default function LoginPage() {
  const t = useTranslations("auth");
  const [state, action, pending] = useActionState(loginAction, undefined);
  return (
    <form action={action} className="space-y-4">
      <h1 className="h1">{t("loginTitle")}</h1>
      {state?.error && <p className="rounded-md bg-red-50 p-2 text-sm text-red-700">{t("invalid")}</p>}
      <div><label className="label" htmlFor="email">{t("email")}</label><input id="email" name="email" type="email" required className="input" autoComplete="email" /></div>
      <div><label className="label" htmlFor="password">{t("password")}</label><input id="password" name="password" type="password" required className="input" autoComplete="current-password" /></div>
      <button className="btn-primary w-full" disabled={pending}>{t("login")}</button>
      <p className="muted text-center">{t("noAccount")} <Link className="text-indigo-600" href="/signup">{t("signup")}</Link></p>
    </form>
  );
}
