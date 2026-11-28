// Profile score (0-100) built on the three factors Google says drive local ranking:
// relevance (complete, accurate, keyword-aligned profile), prominence (reviews, rating,
// engagement) and activity signals Google surfaces in the profile strength meter
// (photos, posts, replies). Distance is not controllable, so it is not scored.
// Each check returns points and, when not maxed, a concrete fix-it task.

export interface ScoreInput {
  title: string;
  primaryCategory?: string | null;
  additionalCategories: string[];
  description?: string | null;
  phone?: string | null;
  websiteUrl?: string | null;
  address?: string | null;
  hasHours: boolean;
  hasSpecialHours: boolean;
  attributesCount: number;
  servicesCount: number;
  productsCount: number;
  photoCount: number;
  lastPhotoAt?: Date | null;
  lastPostAt?: Date | null;
  averageRating?: number | null;
  reviewCount: number;
  replyRate?: number | null;
  medianReplyHours?: number | null;
  verified: boolean;
  keywords: string[];
}

export type Pillar = "completeness" | "relevance" | "reputation" | "activity";

export interface ScoreCheck {
  id: string;
  pillar: Pillar;
  points: number;
  max: number;
  /** i18n key for the fix-it task; absent when the check is maxed. */
  taskKey?: string;
  taskParams?: Record<string, string | number>;
  impact: "high" | "medium" | "low";
}

export interface ScoreResult {
  score: number;
  pillars: Record<Pillar, { points: number; max: number }>;
  checks: ScoreCheck[];
  /** Open tasks sorted by points recoverable, biggest first. */
  tasks: ScoreCheck[];
}

const DAY = 86_400_000;

function daysSince(d: Date | null | undefined, now: Date): number {
  return d ? (now.getTime() - d.getTime()) / DAY : Infinity;
}

function check(
  id: string,
  pillar: Pillar,
  max: number,
  ratio: number,
  impact: ScoreCheck["impact"],
  taskKey: string,
  taskParams?: ScoreCheck["taskParams"],
): ScoreCheck {
  const points = Math.round(max * Math.max(0, Math.min(1, ratio)));
  return { id, pillar, max, points, impact, ...(points < max ? { taskKey, taskParams } : {}) };
}

export function scoreProfile(p: ScoreInput, now = new Date()): ScoreResult {
  const descLen = p.description?.trim().length ?? 0;
  const descText = (p.description ?? "").toLowerCase();
  const kwInDesc = p.keywords.filter((k) => descText.includes(k.toLowerCase())).length;

  const checks: ScoreCheck[] = [
    // Completeness (30)
    check("verified", "completeness", 6, p.verified ? 1 : 0, "high", "score.task.verify"),
    check("hours", "completeness", 5, p.hasHours ? 1 : 0, "high", "score.task.hours"),
    check("phone", "completeness", 3, p.phone ? 1 : 0, "medium", "score.task.phone"),
    check("website", "completeness", 3, p.websiteUrl ? 1 : 0, "medium", "score.task.website"),
    check("address", "completeness", 3, p.address ? 1 : 0, "medium", "score.task.address"),
    check("description", "completeness", 5, descLen >= 250 ? 1 : descLen / 250, "medium", "score.task.description", { min: 250 }),
    check("specialHours", "completeness", 2, p.hasSpecialHours ? 1 : 0, "low", "score.task.specialHours"),
    check("attributes", "completeness", 3, p.attributesCount / 5, "low", "score.task.attributes", { min: 5 }),

    // Relevance (25)
    check("primaryCategory", "relevance", 8, p.primaryCategory ? 1 : 0, "high", "score.task.primaryCategory"),
    check("additionalCategories", "relevance", 4, p.additionalCategories.length / 2, "medium", "score.task.additionalCategories", { min: 2 }),
    check("services", "relevance", 5, (p.servicesCount + p.productsCount) / 5, "medium", "score.task.services", { min: 5 }),
    check("keywords", "relevance", 3, p.keywords.length / 5, "medium", "score.task.keywords", { min: 5 }),
    check("keywordsInDescription", "relevance", 5, p.keywords.length ? kwInDesc / Math.min(3, p.keywords.length) : 0, "medium", "score.task.keywordsInDescription", { min: 3 }),

    // Reputation (30)
    check("reviewCount", "reputation", 10, Math.log10(1 + p.reviewCount) / 2, "high", "score.task.reviewCount", { target: 100 }),
    check("rating", "reputation", 8, p.averageRating ? (p.averageRating - 3) / 1.7 : 0, "high", "score.task.rating"),
    check("replyRate", "reputation", 8, p.replyRate ?? 0, "high", "score.task.replyRate"),
    check(
      "replySpeed",
      "reputation",
      4,
      p.medianReplyHours == null ? 0 : p.medianReplyHours <= 24 ? 1 : p.medianReplyHours <= 72 ? 0.5 : 0,
      "medium",
      "score.task.replySpeed",
    ),

    // Activity (15)
    check("photos", "activity", 5, p.photoCount / 25, "medium", "score.task.photos", { min: 25 }),
    check("photoFreshness", "activity", 4, daysSince(p.lastPhotoAt, now) <= 30 ? 1 : daysSince(p.lastPhotoAt, now) <= 90 ? 0.5 : 0, "medium", "score.task.photoFreshness"),
    check("postFreshness", "activity", 6, daysSince(p.lastPostAt, now) <= 7 ? 1 : daysSince(p.lastPostAt, now) <= 30 ? 0.5 : 0, "high", "score.task.postFreshness"),
  ];

  const pillars = { completeness: { points: 0, max: 0 }, relevance: { points: 0, max: 0 }, reputation: { points: 0, max: 0 }, activity: { points: 0, max: 0 } };
  for (const c of checks) {
    pillars[c.pillar].points += c.points;
    pillars[c.pillar].max += c.max;
  }
  const max = checks.reduce((s, c) => s + c.max, 0);
  const got = checks.reduce((s, c) => s + c.points, 0);
  const tasks = checks.filter((c) => c.taskKey).sort((a, b) => b.max - b.points - (a.max - a.points));
  return { score: Math.round((got / max) * 100), pillars, checks, tasks };
}
