import { getRequestConfig } from "next-intl/server";
import { cookies, headers } from "next/headers";
import { DEFAULT_LOCALE, LOCALE_COOKIE, isLocale, type Locale } from "./config";

async function resolveLocale(): Promise<Locale> {
  const fromCookie = (await cookies()).get(LOCALE_COOKIE)?.value;
  if (isLocale(fromCookie)) return fromCookie;
  const accept = (await headers()).get("accept-language") ?? "";
  for (const part of accept.split(",")) {
    const code = part.split(";")[0].trim().slice(0, 2);
    if (isLocale(code)) return code;
  }
  return DEFAULT_LOCALE;
}

export default getRequestConfig(async () => {
  const locale = await resolveLocale();
  const en = (await import("../../messages/en.json")).default;
  const messages = locale === "en" ? en : deepMerge(en, (await import(`../../messages/${locale}.json`)).default);
  return { locale, messages };
});

// Missing keys in a translation fall back to English.
type Messages = { [key: string]: string | Messages };

function deepMerge(base: Messages, over: Messages): Messages {
  const out: Messages = { ...base };
  for (const k of Object.keys(over ?? {})) {
    const v = over[k];
    const b = base?.[k];
    out[k] = typeof v === "object" && v ? deepMerge(typeof b === "object" ? b : {}, v) : v;
  }
  return out;
}
