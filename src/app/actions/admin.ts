"use server";
// Platform owner actions for /admin. Every action re-checks platform admin rights.
import { randomBytes } from "node:crypto";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { db } from "@/lib/db";
import { platformAudit, requirePlatformAdmin } from "@/lib/auth/admin";
import { getCatalog, resetCatalog, saveCatalog } from "@/lib/billing/catalog";
import type { PricingCatalog } from "@/lib/billing/plans";
import { parsePricingForm } from "@/lib/billing/pricingForm";
import { workspaceDefaults } from "@/lib/services/workspace";

export async function savePricingAction(form: FormData) {
  const admin = await requirePlatformAdmin();
  const before = await getCatalog();
  let next: PricingCatalog;
  try {
    next = parsePricingForm(form, before);
  } catch (err) {
    redirect(`/admin/pricing?error=${encodeURIComponent((err as Error).message)}`);
  }
  await saveCatalog(next, admin.id);
  await platformAudit(admin.id, "pricing.update", { before, after: next });
  revalidatePath("/", "layout");
  redirect("/admin/pricing?saved=1");
}

export async function resetPricingAction() {
  const admin = await requirePlatformAdmin();
  const before = await getCatalog();
  await resetCatalog();
  await platformAudit(admin.id, "pricing.reset", { before });
  revalidatePath("/", "layout");
  redirect("/admin/pricing?saved=1");
}

const ClientSchema = z.object({
  company: z.string().trim().min(1),
  ownerName: z.string().trim().default(""),
  ownerEmail: z.string().trim().toLowerCase().email(),
  isAgency: z.boolean(),
  plan: z.enum(["SOLO", "GROWTH", "AGENCY"]),
  status: z.enum(["TRIALING", "ACTIVE"]),
  trialDays: z.coerce.number().int().min(0).max(365),
  locations: z.coerce.number().int().min(0).max(100000),
  interval: z.enum(["MONTH", "YEAR"]),
  currency: z.string().length(3),
  locale: z.string().min(2).max(5),
  timeZone: z.string().min(1),
});

export async function createClientAction(form: FormData) {
  const admin = await requirePlatformAdmin();
  const parsed = ClientSchema.safeParse({
    company: form.get("company"), ownerName: form.get("ownerName") ?? "", ownerEmail: form.get("ownerEmail"),
    isAgency: form.get("isAgency") === "on", plan: form.get("plan"), status: form.get("status"),
    trialDays: form.get("trialDays") || 0, locations: form.get("locations") || 0, interval: form.get("interval") ?? "MONTH",
    currency: String(form.get("currency") ?? "USD").toUpperCase(), locale: form.get("locale") ?? "en", timeZone: form.get("timeZone") || "UTC",
  });
  if (!parsed.success) redirect(`/admin/clients/new?error=${encodeURIComponent(parsed.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("; "))}`);
  const c = parsed.data;
  if (c.plan === "AGENCY" && !c.isAgency) redirect(`/admin/clients/new?error=${encodeURIComponent("The Agency plan is for agency accounts. Tick 'Agency' or choose another plan.")}`);

  const existingUser = await db.user.findUnique({ where: { email: c.ownerEmail } });
  const now = Date.now();
  const workspace = await db.workspace.create({
    data: {
      ...workspaceDefaults({ company: c.company, currency: c.currency, locale: c.locale, timeZone: c.timeZone, isAgency: c.isAgency, ownerUserId: existingUser?.id }),
      subscription: {
        create: {
          plan: c.plan, status: c.status, interval: c.interval, currency: c.currency, locationQuantity: c.locations,
          trialEndsAt: c.status === "TRIALING" ? new Date(now + c.trialDays * 86_400_000) : null,
          currentPeriodEnd: c.status === "ACTIVE" ? new Date(now + (c.interval === "YEAR" ? 365 : 30) * 86_400_000) : null,
        },
      },
    },
  });
  if (!existingUser) {
    await db.invite.create({
      data: { workspaceId: workspace.id, email: c.ownerEmail, role: "OWNER", locationIds: [], token: randomBytes(24).toString("base64url"), expiresAt: new Date(now + 30 * 86_400_000) },
    });
  }
  await platformAudit(admin.id, "client.create", { workspaceId: workspace.id, after: { ...c, ownerExisted: !!existingUser } });
  redirect(`/admin/clients/${workspace.id}?created=1`);
}

const SubSchema = z.object({
  plan: z.enum(["SOLO", "GROWTH", "AGENCY"]),
  status: z.enum(["TRIALING", "ACTIVE", "PAST_DUE", "CANCELED", "EXPIRED"]),
  interval: z.enum(["MONTH", "YEAR"]),
  locations: z.coerce.number().int().min(0).max(100000),
  currency: z.string().length(3),
  isAgency: z.boolean(),
  trialEndsAt: z.string().optional(),
  currentPeriodEnd: z.string().optional(),
});

const dateOrNull = (s?: string) => (s && !Number.isNaN(Date.parse(s)) ? new Date(`${s}T23:59:59Z`) : null);

export async function updateClientAction(workspaceId: string, form: FormData) {
  const admin = await requirePlatformAdmin();
  const parsed = SubSchema.safeParse({
    plan: form.get("plan"), status: form.get("status"), interval: form.get("interval"), locations: form.get("locations"),
    currency: String(form.get("currency") ?? "USD").toUpperCase(), isAgency: form.get("isAgency") === "on",
    trialEndsAt: String(form.get("trialEndsAt") ?? ""), currentPeriodEnd: String(form.get("currentPeriodEnd") ?? ""),
  });
  if (!parsed.success) redirect(`/admin/clients/${workspaceId}?error=${encodeURIComponent(parsed.error.issues[0].message)}`);
  const d = parsed.data;
  if (d.plan === "AGENCY" && !d.isAgency) redirect(`/admin/clients/${workspaceId}?error=${encodeURIComponent("The Agency plan is for agency accounts.")}`);
  const before = await db.workspace.findUniqueOrThrow({ where: { id: workspaceId }, include: { subscription: true } });
  await db.$transaction([
    db.workspace.update({ where: { id: workspaceId }, data: { isAgency: d.isAgency, currency: d.currency } }),
    db.subscription.upsert({
      where: { workspaceId },
      create: { workspaceId, plan: d.plan, status: d.status, interval: d.interval, currency: d.currency, locationQuantity: d.locations, trialEndsAt: dateOrNull(d.trialEndsAt), currentPeriodEnd: dateOrNull(d.currentPeriodEnd) },
      update: { plan: d.plan, status: d.status, interval: d.interval, currency: d.currency, locationQuantity: d.locations, trialEndsAt: dateOrNull(d.trialEndsAt), currentPeriodEnd: dateOrNull(d.currentPeriodEnd) },
    }),
  ]);
  await platformAudit(admin.id, "client.update", { workspaceId, before: { isAgency: before.isAgency, subscription: before.subscription }, after: d });
  revalidatePath(`/admin/clients/${workspaceId}`);
  redirect(`/admin/clients/${workspaceId}?saved=1`);
}

export async function extendTrialAction(workspaceId: string, form: FormData) {
  const admin = await requirePlatformAdmin();
  const days = Math.max(1, Math.min(365, Number(form.get("days")) || 7));
  const sub = await db.subscription.findUniqueOrThrow({ where: { workspaceId } });
  const from = sub.trialEndsAt && sub.trialEndsAt > new Date() ? sub.trialEndsAt : new Date();
  const trialEndsAt = new Date(from.getTime() + days * 86_400_000);
  await db.subscription.update({ where: { workspaceId }, data: { status: "TRIALING", trialEndsAt } });
  await platformAudit(admin.id, "client.extendTrial", { workspaceId, before: { status: sub.status, trialEndsAt: sub.trialEndsAt }, after: { days, trialEndsAt } });
  redirect(`/admin/clients/${workspaceId}?saved=1`);
}

export async function setPlatformAdminAction(form: FormData) {
  const admin = await requirePlatformAdmin();
  const email = String(form.get("email") ?? "").trim().toLowerCase();
  const grant = form.get("grant") === "1";
  const user = await db.user.findUnique({ where: { email } });
  if (!user) redirect(`/admin?error=${encodeURIComponent(`No OctaPlaces user with email ${email}. They need to sign up first.`)}`);
  if (!grant && user.id === admin.id) redirect(`/admin?error=${encodeURIComponent("You can't remove your own admin access.")}`);
  await db.user.update({ where: { id: user.id }, data: { isPlatformAdmin: grant } });
  await platformAudit(admin.id, grant ? "admin.grant" : "admin.revoke", { after: { email } });
  redirect("/admin?saved=1");
}
