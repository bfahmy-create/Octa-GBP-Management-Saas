"use server";
import { redirect } from "next/navigation";
import { cookies } from "next/headers";
import { z } from "zod";
import { createSession, destroySession } from "@/lib/auth/session";
import { signUp, verifyLogin } from "@/lib/services/workspace";
import { LOCALE_COOKIE, isLocale } from "@/i18n/config";
import { SUPPORTED_CURRENCIES } from "@/lib/billing/currency";
import { isValidTimeZone } from "@/lib/time";

export type FormState = { error?: string } | undefined;

const SignupSchema = z.object({
  name: z.string().trim().min(1).max(100),
  email: z.string().trim().email(),
  password: z.string().min(8).max(200),
  company: z.string().trim().min(1).max(120),
  accountType: z.enum(["single", "agency"]),
  currency: z.string().refine((c) => SUPPORTED_CURRENCIES.includes(c)),
  timeZone: z.string().refine(isValidTimeZone),
});

export async function signupAction(_: FormState, form: FormData): Promise<FormState> {
  const parsed = SignupSchema.safeParse(Object.fromEntries(form));
  if (!parsed.success) return { error: "invalid" };
  const cookieLocale = (await cookies()).get(LOCALE_COOKIE)?.value;
  const locale = isLocale(cookieLocale) ? cookieLocale : "en";
  try {
    const { user, workspace } = await signUp({ ...parsed.data, locale, isAgency: parsed.data.accountType === "agency" });
    await createSession(user.id, workspace.id);
  } catch (e) {
    if (e instanceof Error && e.message === "EMAIL_TAKEN") return { error: "emailTaken" };
    throw e;
  }
  redirect("/app/locations?welcome=1");
}

export async function loginAction(_: FormState, form: FormData): Promise<FormState> {
  const user = await verifyLogin(String(form.get("email") ?? ""), String(form.get("password") ?? ""));
  if (!user) return { error: "invalid" };
  await createSession(user.id);
  (await cookies()).set(LOCALE_COOKIE, user.locale, { path: "/", maxAge: 31536000, sameSite: "lax" });
  redirect("/app");
}

export async function logoutAction() {
  await destroySession();
  redirect("/");
}
