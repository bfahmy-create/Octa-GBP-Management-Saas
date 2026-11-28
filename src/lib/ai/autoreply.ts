// Decides what to do with an incoming review/message given the workspace's auto-reply rules.
// Pure logic (no I/O) so it is fully unit-tested.

import type { Category } from "./categories";
import { fillTemplate } from "./categories";
import type { Classification } from "./provider";

export type ReplyMode = "OFF" | "AI_WRITE" | "AI_CLASSIFY_PRESET";

export interface Rule {
  id: string;
  mode: ReplyMode;
  minRating: number;
  maxRating: number;
  categories: string[];
  requireApproval: boolean;
  delayMinutes: number;
  enabled: boolean;
}

export interface Template {
  category: string;
  language: string;
  body: string;
}

export type Decision =
  | { action: "none"; reason: string }
  | { action: "escalate"; reason: string }
  | { action: "preset"; ruleId: string; body: string; send: boolean; delayMinutes: number }
  | { action: "ai_write"; ruleId: string; send: boolean; delayMinutes: number };

export function decide(args: {
  rating: number | null;
  classification: Classification;
  rules: Rule[];
  templates: Template[];
  authorName: string;
  businessName: string;
  fallbackLanguage: string;
}): Decision {
  const { classification: c } = args;
  if (c.category === "spam") return { action: "none", reason: "spam" };
  if (c.needsHuman) return { action: "escalate", reason: "needs_human" };

  const rating = args.rating ?? 3;
  const rule = args.rules.find(
    (r) =>
      r.enabled &&
      r.mode !== "OFF" &&
      rating >= r.minRating &&
      rating <= r.maxRating &&
      (r.categories.length === 0 || r.categories.includes(c.category)),
  );
  if (!rule) return { action: "none", reason: "no_matching_rule" };

  const send = !rule.requireApproval;
  if (rule.mode === "AI_WRITE") return { action: "ai_write", ruleId: rule.id, send, delayMinutes: rule.delayMinutes };

  const template = pickTemplate(args.templates, c.category, c.language, args.fallbackLanguage);
  if (!template || !template.body.trim()) return { action: "none", reason: "no_template_for_category" };
  return {
    action: "preset",
    ruleId: rule.id,
    body: fillTemplate(template.body, { name: args.authorName, business: args.businessName }),
    send,
    delayMinutes: rule.delayMinutes,
  };
}

/** Prefer the review's language, then the workspace default, then English. */
export function pickTemplate(templates: Template[], category: Category | string, language: string, fallback: string) {
  const forCat = templates.filter((t) => t.category === category);
  return (
    forCat.find((t) => t.language === language) ??
    forCat.find((t) => t.language === fallback) ??
    forCat.find((t) => t.language === "en") ??
    forCat[0]
  );
}
