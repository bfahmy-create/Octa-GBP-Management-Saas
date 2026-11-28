// Tracked short links: octaplaces.com/l/<slug> -> destination (+UTM tags), one click row per visit.
// We store only coarse, non-identifying data: time, country/region/city from the host's geo headers,
// device type, OS, browser and the referring site's host. No IP address or visitor ID.

import { randomBytes } from "node:crypto";

export const LINK_SOURCES = [
  "google_profile", "google_post", "instagram", "facebook", "whatsapp", "tiktok", "x", "linkedin", "youtube",
  "snapchat", "email", "sms", "qr_print", "website", "ads", "other",
] as const;
export type LinkSource = (typeof LINK_SOURCES)[number];

export const DESTINATION_KINDS = ["website", "review", "maps", "booking", "custom"] as const;
export type DestinationKind = (typeof DESTINATION_KINDS)[number];

const UTM: Record<LinkSource, { source: string; medium: string; campaign?: string }> = {
  google_profile: { source: "google", medium: "organic", campaign: "gbp_listing" },
  google_post: { source: "google", medium: "organic", campaign: "gbp_post" },
  instagram: { source: "instagram", medium: "social" },
  facebook: { source: "facebook", medium: "social" },
  whatsapp: { source: "whatsapp", medium: "messaging" },
  tiktok: { source: "tiktok", medium: "social" },
  x: { source: "x", medium: "social" },
  linkedin: { source: "linkedin", medium: "social" },
  youtube: { source: "youtube", medium: "social" },
  snapchat: { source: "snapchat", medium: "social" },
  email: { source: "newsletter", medium: "email" },
  sms: { source: "sms", medium: "sms" },
  qr_print: { source: "qr", medium: "offline" },
  website: { source: "website", medium: "referral" },
  ads: { source: "ads", medium: "cpc" },
  other: { source: "other", medium: "referral" },
};

export function newSlug(length = 7): string {
  const alphabet = "abcdefghijkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789"; // no look-alikes
  const bytes = randomBytes(length);
  return Array.from(bytes, (b) => alphabet[b % alphabet.length]).join("");
}

export const slugify = (s: string) =>
  s.toLowerCase().normalize("NFKD").replace(/[^a-z0-9]+/g, "_").replace(/^_|_$/g, "").slice(0, 40) || "branch";

export function shortUrl(slug: string, base = process.env.APP_URL ?? "http://localhost:3000") {
  return `${base.replace(/\/$/, "")}/l/${slug}`;
}

/** Adds utm_* tags to website/custom destinations unless the URL already has them. Google review/maps links stay untouched. */
export function withUtm(link: { destinationUrl: string; destinationKind: string; source: string; campaign: string | null; addUtm: boolean }, branchTitle?: string | null): string {
  if (!link.addUtm || link.destinationKind === "review" || link.destinationKind === "maps") return link.destinationUrl;
  let url: URL;
  try {
    url = new URL(link.destinationUrl);
  } catch {
    return link.destinationUrl;
  }
  const u = UTM[link.source as LinkSource] ?? UTM.other;
  const set = (k: string, v?: string | null) => { if (v && !url.searchParams.has(k)) url.searchParams.set(k, v); };
  set("utm_source", u.source);
  set("utm_medium", u.medium);
  set("utm_campaign", link.campaign || u.campaign || "octaplaces");
  if (branchTitle) set("utm_content", slugify(branchTitle));
  return url.toString();
}

const BOT = /bot|crawler|spider|crawling|preview|facebookexternalhit|whatsapp\/|slackbot|discordbot|telegrambot|embedly|curl|wget|python-requests|headless|lighthouse|pingdom|uptime/i;

export function parseUserAgent(ua: string) {
  const isBot = BOT.test(ua);
  const tablet = /ipad|tablet|(android(?!.*mobile))/i.test(ua);
  const mobile = !tablet && /mobi|iphone|android|windows phone/i.test(ua);
  const os = /windows/i.test(ua) ? "Windows" : /iphone|ipad|ios/i.test(ua) ? "iOS" : /android/i.test(ua) ? "Android" : /mac os x|macintosh/i.test(ua) ? "macOS" : /linux/i.test(ua) ? "Linux" : "Other";
  const browser = /edg\//i.test(ua) ? "Edge" : /samsungbrowser/i.test(ua) ? "Samsung Internet" : /opr\/|opera/i.test(ua) ? "Opera" : /chrome|crios/i.test(ua) ? "Chrome" : /firefox|fxios/i.test(ua) ? "Firefox" : /safari/i.test(ua) ? "Safari" : /instagram/i.test(ua) ? "Instagram" : "Other";
  return { isBot, device: tablet ? "tablet" : mobile ? "mobile" : "desktop", os, browser };
}

/** Coarse location from the hosting provider's headers (Vercel, Cloudflare). Values may be missing. */
export function geoFromHeaders(h: Headers) {
  const dec = (v: string | null) => {
    if (!v) return null;
    try { return decodeURIComponent(v); } catch { return v; }
  };
  return {
    country: dec(h.get("x-vercel-ip-country") ?? h.get("cf-ipcountry")),
    region: dec(h.get("x-vercel-ip-country-region") ?? h.get("cf-region")),
    city: dec(h.get("x-vercel-ip-city") ?? h.get("cf-ipcity")),
  };
}

export function referrerHost(h: Headers): string | null {
  const r = h.get("referer");
  if (!r) return null;
  try { return new URL(r).host.replace(/^www\./, ""); } catch { return null; }
}

/** Hour of day (0-23) of an instant in a time zone. */
export function hourIn(date: Date, timeZone: string): number {
  const h = new Intl.DateTimeFormat("en-GB", { hour: "2-digit", hourCycle: "h23", timeZone }).format(date);
  return Number(h) % 24;
}
