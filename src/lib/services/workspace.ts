import bcrypt from "bcryptjs";
import { db } from "@/lib/db";
import { CATEGORIES, DEFAULT_TEMPLATES } from "@/lib/ai/categories";
import { TRIAL } from "@/lib/billing/plans";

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
  const trialEndsAt = new Date(Date.now() + TRIAL.days * 86_400_000);

  return db.$transaction(async (tx) => {
    const user = await tx.user.create({ data: { email, name: args.name, passwordHash, locale: args.locale, timeZone: args.timeZone } });
    const workspace = await tx.workspace.create({
      data: {
        name: args.company,
        slug: slugify(args.company),
        currency: args.currency,
        defaultLocale: args.locale,
        timeZone: args.timeZone,
        isAgency: args.isAgency,
        memberships: { create: { userId: user.id, role: "OWNER" } },
        subscription: { create: { plan: TRIAL.plan, status: "TRIALING", trialEndsAt, currency: args.currency, locationQuantity: 0 } },
        replyTemplates: {
          create: CATEGORIES.filter((c) => DEFAULT_TEMPLATES[c]).map((category) => ({ category, language: "en", body: DEFAULT_TEMPLATES[category] })),
        },
        autoReplyRules: {
          create: [
            // Happy reviews: classify and send the matching preset after 30 minutes.
            { mode: "AI_CLASSIFY_PRESET", minRating: 4, maxRating: 5, requireApproval: false, delayMinutes: 30 },
            // Unhappy reviews: AI drafts a tailored reply, a human approves.
            { mode: "AI_WRITE", minRating: 1, maxRating: 3, requireApproval: true, delayMinutes: 0 },
          ],
        },
      },
    });
    return { user, workspace };
  });
}

export async function verifyLogin(email: string, password: string) {
  const user = await db.user.findUnique({ where: { email: email.trim().toLowerCase() } });
  if (!user) return null;
  return (await bcrypt.compare(password, user.passwordHash)) ? user : null;
}
