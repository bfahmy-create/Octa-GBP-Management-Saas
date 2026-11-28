"use server";
import { cookies } from "next/headers";
import { revalidatePath } from "next/cache";
import { LOCALE_COOKIE, isLocale } from "@/i18n/config";
import { db } from "@/lib/db";
import { currentUserId } from "@/lib/auth/session";

export async function setLocale(locale: string) {
  if (!isLocale(locale)) return;
  (await cookies()).set(LOCALE_COOKIE, locale, { path: "/", maxAge: 60 * 60 * 24 * 365, sameSite: "lax" });
  const uid = await currentUserId();
  if (uid) await db.user.update({ where: { id: uid }, data: { locale } });
  revalidatePath("/", "layout");
}
