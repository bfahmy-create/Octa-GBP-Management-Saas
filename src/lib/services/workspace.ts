import bcrypt from "bcryptjs";
import { db } from "@/lib/db";
import { CATEGORIES, DEFAULT_TEMPLATES } from "@/lib/ai/categories";
import { getCatalog } from "@/lib/billing/catalog";

function slugify(s: string) {
  const base = s.toLowerCase().normalize("NFKD").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "workspace";
  return `${base}-${Math.random().toString(36).slice(2, 7)}`;
}

/** Self-serve signup: user + workspace + 14-day trial + sensible auto-reply defaults. */
export async function signUp(args: {
  name: string;
  email: string;
  password: string;
  company: string;
  locale: string;
  timeZone: string;
  currency: string;
  isAgency: boolean;
}) {
  const email = args.email.trim().toLowerCase();
  if (await db.user.findUnique({ where: { email } })) throw new Error("EMAIL_TAKEN");
  const passwordHash = await bcrypt.hash(args.password, 12);
  const { trial } = await getCatalog();
  const trialEndsAt = new Date(Date.now() + trial.days * 86_400_000);

  return db.$transaction(async (tx) => {
    const user = await tx.user.create({ data: { email, name: args.name, passwordHash, locale: args.locale, timeZone: args.timeZone } });
    const workspace = await tx.workspace.create({
      data: {
        ...workspaceDefaults({ ...args, ownerUserId: user.id }),
        subscription: { create: { plan: trial.plan, status: "TRIALING", trialEndsAt, currency: args.currency, locationQuantity: 0 } },
      },
    });
    return { user, workspace };
  });
}

/** Fields for a new workspace with default reply templates and auto-reply rules. Used by signup and /admin. */
export function workspaceDefaults(args: { company: string; currency: string; locale: string; timeZone: string; isAgency: boolean; ownerUserId?: string }) {
  return {
    name: args.company,
    slug: slugify(args.company),
    currency: args.currency,
    defaultLocale: args.locale,
    timeZone: args.timeZone,
    isAgency: args.isAgency,
    ...(args.ownerUserId ? { memberships: { create: { userId: args.ownerUserId, role: "OWNER" as const } } } : {}),
    replyTemplates: {
      create: CATEGORIES.filter((c) => DEFAULT_TEMPLATES[c]).map((category) => ({ category, language: "en", body: DEFAULT_TEMPLATES[category] })),
    },
    autoReplyRules: {
      create: [
        // Happy reviews: classify and send the matching preset after 30 minutes.
        { mode: "AI_CLASSIFY_PRESET" as const, minRating: 4, maxRating: 5, requireApproval: false, delayMinutes: 30 },
        // Unhappy reviews: AI drafts a tailored reply, a human approves.
        { mode: "AI_WRITE" as const, minRating: 1, maxRating: 3, requireApproval: true, delayMinutes: 0 },
      ],
    },
  };
}

export async function verifyLogin(email: string, password: string) {
  const user = await db.user.findUnique({ where: { email: email.trim().toLowerCase() } });
  if (!user) return null;
  return (await bcrypt.compare(password, user.passwordHash)) ? user : null;
}
