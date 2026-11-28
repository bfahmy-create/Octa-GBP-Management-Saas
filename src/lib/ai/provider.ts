// AI behind one interface so the model/vendor can change without touching features.
// ClaudeAiProvider uses the Anthropic SDK; RuleBasedAiProvider works with no API key
// (and is the fallback when the API is unavailable or declines a request).

import Anthropic from "@anthropic-ai/sdk";
import { zodOutputFormat } from "@anthropic-ai/sdk/helpers/zod";
import { z } from "zod/v4";
import { CATEGORIES, type Category } from "./categories";

export interface ReviewInput {
  body: string;
  rating?: number | null;
  authorName: string;
  businessName: string;
  businessCategory?: string | null;
}

export interface Classification {
  category: Category;
  sentiment: "positive" | "neutral" | "negative";
  language: string; // ISO 639-1
  needsHuman: boolean; // legal threats, safety issues, very angry customers
}

export interface DraftOptions {
  tone: "warm" | "professional" | "concise";
  keywords?: string[];
  /** Reply language; defaults to the review's language. */
  language?: string;
  signature?: string;
}

export interface KeywordContext {
  businessName: string;
  category?: string | null;
  city?: string | null;
  country?: string | null;
  description?: string | null;
  services?: string[];
  language: string;
}

export interface AiProvider {
  readonly id: string;
  classify(review: ReviewInput): Promise<Classification>;
  draftReply(review: ReviewInput, opts: DraftOptions): Promise<string>;
  suggestKeywords(ctx: KeywordContext, count?: number): Promise<string[]>;
}

const ClassificationSchema = z.object({
  category: z.enum(CATEGORIES),
  sentiment: z.enum(["positive", "neutral", "negative"]),
  language: z.string().describe("ISO 639-1 code of the review text, e.g. en, ar, fr"),
  needsHuman: z.boolean().describe("true for legal threats, health/safety issues, discrimination or very angry customers"),
});

const KeywordSchema = z.object({ keywords: z.array(z.string()) });

export class ClaudeAiProvider implements AiProvider {
  readonly id = "claude";
  private client = new Anthropic();
  private model = process.env.AI_MODEL || "claude-opus-5-5";
  private fallback = new RuleBasedAiProvider();

  async classify(review: ReviewInput): Promise<Classification> {
    try {
      const res = await this.client.messages.parse({
        model: this.model,
        max_tokens: 1024,
        output_config: { effort: "low", format: zodOutputFormat(ClassificationSchema) },
        system:
          "You classify customer reviews and messages for a local business. " +
          `Pick exactly one category from: ${CATEGORIES.join(", ")}. ` +
          "Use 'spam' only for off-topic, fake or abusive content.",
        messages: [
          {
            role: "user",
            content: `Business: ${review.businessName} (${review.businessCategory ?? "local business"})\nRating: ${review.rating ?? "n/a"}\nReview by ${review.authorName}:\n"""${review.body}"""`,
          },
        ],
      });
      if (res.stop_reason === "refusal" || !res.parsed_output) return this.fallback.classify(review);
      return res.parsed_output;
    } catch (err) {
      console.error("[ai] classify failed, using rule-based fallback", err);
      return this.fallback.classify(review);
    }
  }

  async draftReply(review: ReviewInput, opts: DraftOptions): Promise<string> {
    try {
      const res = await this.client.messages.create({
        model: this.model,
        max_tokens: 2048,
        output_config: { effort: "low" },
        system:
          "You write public replies to Google reviews on behalf of a local business owner. " +
          "Reply in the same language as the review unless told otherwise. Keep it under 90 words, " +
          "human and specific to what the customer said. Never invent facts, discounts or promises. " +
          "For negative reviews: apologise, acknowledge the specific issue, invite them to continue offline. " +
          "Work in up to two of the given keywords only if it reads naturally. Output only the reply text.",
        messages: [
          {
            role: "user",
            content:
              `Business: ${review.businessName} (${review.businessCategory ?? "local business"})\n` +
              `Tone: ${opts.tone}\n` +
              (opts.language ? `Reply language: ${opts.language}\n` : "") +
              (opts.keywords?.length ? `Keywords: ${opts.keywords.join(", ")}\n` : "") +
              (opts.signature ? `Sign off as: ${opts.signature}\n` : "") +
              `Rating: ${review.rating ?? "n/a"}\nReviewer: ${review.authorName}\nReview:\n"""${review.body}"""`,
          },
        ],
      });
      if (res.stop_reason === "refusal") return this.fallback.draftReply(review, opts);
      const text = res.content.flatMap((b) => (b.type === "text" ? [b.text] : [])).join("").trim();
      return text || this.fallback.draftReply(review, opts);
    } catch (err) {
      console.error("[ai] draftReply failed, using fallback", err);
      return this.fallback.draftReply(review, opts);
    }
  }

  async suggestKeywords(ctx: KeywordContext, count = 10): Promise<string[]> {
    try {
      const res = await this.client.messages.parse({
        model: this.model,
        max_tokens: 2048,
        output_config: { effort: "medium", format: zodOutputFormat(KeywordSchema) },
        system:
          "You are a local SEO expert for Google Business Profiles. Suggest search phrases real customers type " +
          "into Google Maps/Search to find this kind of business in its city: service + category + location " +
          "intent, 'near me' variants and high-intent long-tail phrases. Write them in the requested language. " +
          "No brand names of competitors.",
        messages: [
          {
            role: "user",
            content:
              `Business: ${ctx.businessName}\nCategory: ${ctx.category ?? "unknown"}\nCity: ${ctx.city ?? ""}, ${ctx.country ?? ""}\n` +
              `Services: ${(ctx.services ?? []).join(", ") || "n/a"}\nDescription: ${ctx.description ?? "n/a"}\n` +
              `Language: ${ctx.language}\nReturn ${count} keywords.`,
          },
        ],
      });
      if (res.stop_reason === "refusal" || !res.parsed_output) return this.fallback.suggestKeywords(ctx, count);
      return res.parsed_output.keywords.slice(0, count);
    } catch (err) {
      console.error("[ai] suggestKeywords failed, using fallback", err);
      return this.fallback.suggestKeywords(ctx, count);
    }
  }
}

// --- Rule-based fallback -------------------------------------------------------------

const RULES: [Category, RegExp][] = [
  ["question_hours", /\b(open|close|hours|holiday|sunday|saturday)\b|مواعيد|ساعات|مفتوح/i],
  ["question_booking", /\b(book|booking|appointment|reserv|availability)\b|حجز|موعد/i],
  ["question_price", /\b(how much|price list|quote|cost of)\b|كم سعر|بكام/i],
  ["question_location", /\b(parking|directions|where is|find you)\b|عنوان|مكان|موقف/i],
  ["complaint_wait", /\b(wait|waited|waiting|slow|late|delay)\w*|انتظار|تأخير|متأخر/i],
  ["complaint_price", /\b(expensive|overpriced|overcharg|refund|bill)\w*|غالي|سعر مرتفع|استرداد/i],
  ["complaint_service", /\b(rude|unprofessional|ignored|attitude|staff were)\b|سيء|معاملة|وقح/i],
  ["complaint_quality", /\b(cold|dirty|broken|bad quality|disgusting|stale|poor)\b|ردي|وسخ|سيئة/i],
  ["praise_staff", /\b(thank(s)? to|shout ?out|ask for)\s+[A-Z]|\b(staff|team) (was|were) (great|amazing|lovely)/i],
];

function detectLanguage(text: string): string {
  if (/[؀-ۿ]/.test(text)) return "ar";
  if (/[Ѐ-ӿ]/.test(text)) return "ru";
  if (/[぀-ヿ]/.test(text)) return "ja";
  if (/[àâçéèêëîïôûùüÿœæ]/i.test(text) && /\b(le|la|les|très|merci)\b/i.test(text)) return "fr";
  if (/[ñáéíóú¿¡]/i.test(text) && /\b(el|la|muy|gracias)\b/i.test(text)) return "es";
  if (/[äöüß]/i.test(text) && /\b(und|sehr|danke)\b/i.test(text)) return "de";
  if (/[çğıöşü]/i.test(text) && /\b(ve|çok|teşekkür)\b/i.test(text)) return "tr";
  return "en";
}

export class RuleBasedAiProvider implements AiProvider {
  readonly id = "rules";

  async classify(review: ReviewInput): Promise<Classification> {
    const text = review.body ?? "";
    const rating = review.rating ?? 3;
    const sentiment = rating >= 4 ? "positive" : rating <= 2 ? "negative" : "neutral";
    let category: Category = rating >= 4 ? "praise" : rating <= 2 ? "complaint_service" : "other";
    for (const [cat, re] of RULES) {
      if (re.test(text)) {
        const isComplaint = cat.startsWith("complaint");
        if (isComplaint && rating >= 4) continue;
        category = cat;
        break;
      }
    }
    if (!text.trim() && rating >= 4) category = "praise";
    const needsHuman = /\b(lawyer|sue|police|food poisoning|allerg|discriminat)\w*|محامي|شرطة|تسمم/i.test(text);
    return { category, sentiment, language: detectLanguage(text), needsHuman };
  }

  async draftReply(review: ReviewInput, opts: DraftOptions): Promise<string> {
    const { DEFAULT_TEMPLATES, fillTemplate } = await import("./categories");
    const c = await this.classify(review);
    const body = DEFAULT_TEMPLATES[c.category] || DEFAULT_TEMPLATES.other;
    const text = fillTemplate(body, { name: review.authorName, business: review.businessName });
    return opts.signature ? `${text}\n${opts.signature}` : text;
  }

  async suggestKeywords(ctx: KeywordContext, count = 10): Promise<string[]> {
    const cat = (ctx.category ?? "business").toLowerCase();
    const city = ctx.city ?? "";
    const base = [
      `${cat} ${city}`,
      `best ${cat} in ${city}`,
      `${cat} near me`,
      `${cat} open now`,
      `top rated ${cat} ${city}`,
      ...(ctx.services ?? []).map((s) => `${s.toLowerCase()} ${city}`),
      `affordable ${cat} ${city}`,
      `${cat} reviews ${city}`,
    ];
    return [...new Set(base.map((k) => k.replace(/\s+/g, " ").trim()))].filter(Boolean).slice(0, count);
  }
}

let instance: AiProvider | null = null;
export function getAi(): AiProvider {
  if (!instance) instance = process.env.ANTHROPIC_API_KEY ? new ClaudeAiProvider() : new RuleBasedAiProvider();
  return instance;
}
