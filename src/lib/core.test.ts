import { describe, expect, it } from "vitest";
import { scoreProfile, type ScoreInput } from "./score";
import { can, canAssignRole, canAccessLocation } from "./rbac";
import { zonedWallTimeToUtc, inQuietHours } from "./time";
import { decide, type Rule } from "./ai/autoreply";
import { RuleBasedAiProvider } from "./ai/provider";

const empty: ScoreInput = {
  title: "X", additionalCategories: [], hasHours: false, hasSpecialHours: false, attributesCount: 0,
  servicesCount: 0, productsCount: 0, photoCount: 0, reviewCount: 0, verified: false, keywords: [],
};

describe("profile score", () => {
  it("is 0 for an empty profile and lists tasks biggest first", () => {
    const r = scoreProfile(empty);
    expect(r.score).toBe(0);
    expect(r.tasks[0].max).toBeGreaterThanOrEqual(r.tasks.at(-1)!.max);
  });
  it("is 100 for a complete, active profile", () => {
    const now = new Date("2026-11-28T00:00:00Z");
    const r = scoreProfile(
      {
        ...empty, primaryCategory: "Dentist", additionalCategories: ["a", "b"], verified: true, hasHours: true,
        hasSpecialHours: true, phone: "1", websiteUrl: "x", address: "y", attributesCount: 5, servicesCount: 5,
        description: "teeth whitening dubai ".repeat(15) + "dental implants emergency dentist",
        keywords: ["teeth whitening", "dental implants", "emergency dentist", "dentist dubai", "braces"],
        reviewCount: 99, averageRating: 4.7, replyRate: 1, medianReplyHours: 5, photoCount: 30,
        lastPhotoAt: new Date("2026-11-20"), lastPostAt: new Date("2026-11-25"),
      },
      now,
    );
    expect(r.score).toBe(100);
    expect(r.tasks).toHaveLength(0);
  });
});

describe("rbac", () => {
  it("enforces the role matrix", () => {
    expect(can("OWNER", "billing.manage")).toBe(true);
    expect(can("ADMIN", "billing.manage")).toBe(false);
    expect(can("RESPONDER", "reviews.reply")).toBe(true);
    expect(can("RESPONDER", "posts.publish")).toBe(false);
    expect(canAssignRole("ADMIN", "OWNER")).toBe(false);
    expect(canAssignRole("ADMIN", "MANAGER")).toBe(true);
    expect(canAccessLocation({ role: "MANAGER", allLocations: false, locationIds: ["a"] }, "b")).toBe(false);
  });
});

describe("time zones", () => {
  it("converts branch wall-clock time to UTC", () => {
    expect(zonedWallTimeToUtc("2026-12-01T10:00", "Africa/Cairo").toISOString()).toBe("2026-12-01T08:00:00.000Z");
    expect(zonedWallTimeToUtc("2026-12-01T10:00", "Asia/Dubai").toISOString()).toBe("2026-12-01T06:00:00.000Z");
    expect(zonedWallTimeToUtc("2026-07-01T10:00", "Europe/London").toISOString()).toBe("2026-07-01T09:00:00.000Z");
  });
  it("detects quiet hours across midnight", () => {
    expect(inQuietHours(new Date("2026-12-01T21:30:00Z"), "Asia/Dubai", "22:00", "07:00")).toBe(true);
    expect(inQuietHours(new Date("2026-12-01T08:00:00Z"), "Asia/Dubai", "22:00", "07:00")).toBe(false);
  });
});

describe("auto-reply", () => {
  const rules: Rule[] = [
    { id: "pos", mode: "AI_CLASSIFY_PRESET", minRating: 4, maxRating: 5, categories: [], requireApproval: false, delayMinutes: 10, enabled: true },
    { id: "neg", mode: "AI_WRITE", minRating: 1, maxRating: 3, categories: [], requireApproval: true, delayMinutes: 0, enabled: true },
  ];
  const templates = [
    { category: "praise", language: "en", body: "Thanks {name} from {business}!" },
    { category: "praise", language: "ar", body: "شكراً {name}!" },
  ];
  const ai = new RuleBasedAiProvider();

  it("sends the preset in the reviewer's language", async () => {
    const c = await ai.classify({ body: "خدمة ممتازة", rating: 5, authorName: "Omar Ali", businessName: "Cafe" });
    const d = decide({ rating: 5, classification: c, rules, templates, authorName: "Omar Ali", businessName: "Cafe", fallbackLanguage: "en" });
    expect(d).toMatchObject({ action: "preset", body: "شكراً Omar!", send: true });
  });
  it("drafts an AI reply for approval on negative reviews", async () => {
    const c = await ai.classify({ body: "We waited 40 minutes", rating: 2, authorName: "Ann", businessName: "Cafe" });
    expect(c.category).toBe("complaint_wait");
    const d = decide({ rating: 2, classification: c, rules, templates, authorName: "Ann", businessName: "Cafe", fallbackLanguage: "en" });
    expect(d).toMatchObject({ action: "ai_write", send: false });
  });
  it("escalates legal threats to a human", async () => {
    const c = await ai.classify({ body: "I will call my lawyer", rating: 1, authorName: "B", businessName: "Cafe" });
    expect(decide({ rating: 1, classification: c, rules, templates, authorName: "B", businessName: "Cafe", fallbackLanguage: "en" }).action).toBe("escalate");
  });
});
