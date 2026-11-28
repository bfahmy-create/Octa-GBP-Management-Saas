/* eslint-disable @typescript-eslint/no-explicit-any -- Google API responses are loosely typed JSON; fields are read defensively. */
// Business Profile API client. LiveGbpClient calls Google; DemoGbpClient returns realistic
// sample data so the whole product works before Google approves API access.
// Note: Google discontinued the Q&A API (3 Nov 2025) and Business Messages (Jul 2024),
// so there are no methods for those.

import { decrypt } from "@/lib/crypto";
import { refreshAccessToken } from "./oauth";

export interface GbpAccount {
  name: string; // accounts/123
  accountName: string;
  type: string;
}

export interface GbpLocation {
  name: string; // locations/456
  title: string;
  primaryCategory?: string;
  additionalCategories: string[];
  address?: string;
  city?: string;
  country?: string;
  phone?: string;
  websiteUrl?: string;
  description?: string;
  hasHours: boolean;
  hasSpecialHours: boolean;
  verified: boolean;
  hasGoogleUpdates: boolean; // Google-suggested edits pending (Profile Guardian)
  placeId?: string;
  mapsUri?: string;
  newReviewUri?: string;
  openStatus?: string;
  regularHours?: HoursPeriod[];
  specialHours?: SpecialHours[];
}

/** Weekly opening hours in the location's local time. Days without a period are closed. */
export interface HoursPeriod {
  day: Weekday;
  open: string; // "09:00"
  close: string; // "17:00" ("24:00" = midnight)
}
export type Weekday = "MONDAY" | "TUESDAY" | "WEDNESDAY" | "THURSDAY" | "FRIDAY" | "SATURDAY" | "SUNDAY";
export const WEEKDAYS: Weekday[] = ["MONDAY", "TUESDAY", "WEDNESDAY", "THURSDAY", "FRIDAY", "SATURDAY", "SUNDAY"];

/** A holiday or one-off change. closed=true means closed all day. */
export interface SpecialHours {
  date: string; // "2026-12-25"
  closed: boolean;
  open?: string;
  close?: string;
}

/** Every daily metric the Business Profile Performance API offers. */
export const DAILY_METRICS = [
  "BUSINESS_IMPRESSIONS_MOBILE_SEARCH",
  "BUSINESS_IMPRESSIONS_DESKTOP_SEARCH",
  "BUSINESS_IMPRESSIONS_MOBILE_MAPS",
  "BUSINESS_IMPRESSIONS_DESKTOP_MAPS",
  "CALL_CLICKS",
  "BUSINESS_DIRECTION_REQUESTS",
  "WEBSITE_CLICKS",
  "BUSINESS_CONVERSATIONS",
  "BUSINESS_BOOKINGS",
  "BUSINESS_FOOD_ORDERS",
  "BUSINESS_FOOD_MENU_CLICKS",
] as const;
export type DailyMetric = (typeof DAILY_METRICS)[number];

export interface DailyMetricValue {
  date: string; // "2026-11-27"
  metric: DailyMetric;
  value: number;
}

export interface SearchKeywordCount {
  keyword: string;
  impressions?: number;
  /** Set instead of impressions when Google only says "fewer than N". */
  threshold?: number;
}

/** Fields OctaPlaces can edit on Google. Only the provided keys are changed. */
export interface LocationPatch {
  description?: string;
  phone?: string;
  websiteUrl?: string;
  regularHours?: HoursPeriod[];
  specialHours?: SpecialHours[];
  openStatus?: "OPEN" | "CLOSED_TEMPORARILY";
}

export interface GbpReview {
  reviewId: string;
  name: string; // accounts/x/locations/y/reviews/z
  reviewer: string;
  starRating: number;
  comment: string;
  createTime: string;
  reply?: string;
}

export interface PublishPhoto {
  sourceUrl: string;
  category?: string; // COVER, PROFILE, EXTERIOR, INTERIOR, PRODUCT, AT_WORK, FOOD_AND_DRINK, TEAMS, ADDITIONAL
}

export interface PublishPost {
  languageCode: string;
  summary: string;
  topicType: "STANDARD" | "OFFER" | "EVENT";
  mediaUrls: string[];
  ctaType?: string;
  ctaUrl?: string;
}

export interface GbpClient {
  listAccounts(): Promise<GbpAccount[]>;
  listLocations(account: string): Promise<GbpLocation[]>;
  listReviews(account: string, location: string): Promise<GbpReview[]>;
  replyToReview(reviewName: string, comment: string): Promise<void>;
  uploadPhoto(account: string, location: string, photo: PublishPhoto): Promise<string>;
  createPost(account: string, location: string, post: PublishPost): Promise<string>;
  /** Daily Performance API values, start and end inclusive ("YYYY-MM-DD"). */
  fetchDailyMetrics(location: string, start: string, end: string): Promise<DailyMetricValue[]>;
  /** Search terms that showed the profile during one calendar month. */
  fetchSearchKeywords(location: string, year: number, month: number): Promise<SearchKeywordCount[]>;
  updateLocation(location: string, patch: LocationPatch): Promise<void>;
  /** Booking link shown on the profile (Place Actions API, type APPOINTMENT). */
  setBookingLink(location: string, uri: string): Promise<void>;
}

// --- conversions between Google's shapes and ours ---------------------------------------

const ymd = (d: { year: number; month: number; day: number }) =>
  `${d.year}-${String(d.month).padStart(2, "0")}-${String(d.day).padStart(2, "0")}`;
const hm = (t?: { hours?: number; minutes?: number }) => `${String(t?.hours ?? 0).padStart(2, "0")}:${String(t?.minutes ?? 0).padStart(2, "0")}`;
const toTime = (s: string) => {
  const [h, m] = s.split(":").map(Number);
  return { hours: h, minutes: m || 0 };
};
const toDate = (s: string) => {
  const [year, month, day] = s.split("-").map(Number);
  return { year, month, day };
};

export function hoursFromGoogle(regular: any): HoursPeriod[] {
  return (regular?.periods ?? []).map((p: any) => ({ day: p.openDay, open: hm(p.openTime), close: hm(p.closeTime) }));
}
export function hoursToGoogle(periods: HoursPeriod[]) {
  return {
    periods: periods.map((p) => {
      const overnight = p.close <= p.open && p.close !== "24:00";
      const closeDay = overnight ? WEEKDAYS[(WEEKDAYS.indexOf(p.day) + 1) % 7] : p.day;
      return { openDay: p.day, openTime: toTime(p.open), closeDay, closeTime: toTime(p.close) };
    }),
  };
}
export function specialFromGoogle(special: any): SpecialHours[] {
  return (special?.specialHourPeriods ?? []).map((p: any) =>
    p.closed ? { date: ymd(p.startDate), closed: true } : { date: ymd(p.startDate), closed: false, open: hm(p.openTime), close: hm(p.closeTime) },
  );
}
export function specialToGoogle(list: SpecialHours[]) {
  return {
    specialHourPeriods: list.map((s) =>
      s.closed
        ? { startDate: toDate(s.date), closed: true }
        : { startDate: toDate(s.date), openTime: toTime(s.open ?? "09:00"), closeTime: toTime(s.close ?? "17:00") },
    ),
  };
}

const STAR: Record<string, number> = { ONE: 1, TWO: 2, THREE: 3, FOUR: 4, FIVE: 5 };

export class LiveGbpClient implements GbpClient {
  private accessToken?: string;
  private expiresAt = 0;

  constructor(private encryptedRefreshToken: string) {}

  private async token(): Promise<string> {
    if (this.accessToken && Date.now() < this.expiresAt - 60_000) return this.accessToken;
    const t = await refreshAccessToken(decrypt(this.encryptedRefreshToken));
    this.accessToken = t.access_token;
    this.expiresAt = Date.now() + t.expires_in * 1000;
    return this.accessToken;
  }

  private async call<T>(url: string, init: RequestInit = {}): Promise<T> {
    const res = await fetch(url, {
      ...init,
      headers: { authorization: `Bearer ${await this.token()}`, "content-type": "application/json", ...init.headers },
    });
    if (!res.ok) throw new Error(`Google API ${res.status} ${url}: ${await res.text()}`);
    return (res.status === 204 ? undefined : await res.json()) as T;
  }

  async listAccounts(): Promise<GbpAccount[]> {
    const out: GbpAccount[] = [];
    let pageToken = "";
    do {
      const r = await this.call<{ accounts?: GbpAccount[]; nextPageToken?: string }>(
        `https://mybusinessaccountmanagement.googleapis.com/v1/accounts?pageSize=20${pageToken ? `&pageToken=${pageToken}` : ""}`,
      );
      out.push(...(r.accounts ?? []));
      pageToken = r.nextPageToken ?? "";
    } while (pageToken);
    return out;
  }

  async listLocations(account: string): Promise<GbpLocation[]> {
    const readMask = "name,title,categories,storefrontAddress,phoneNumbers,websiteUri,profile,regularHours,specialHours,metadata,openInfo";
    const out: GbpLocation[] = [];
    let pageToken = "";
    do {
      const r = await this.call<{ locations?: Record<string, any>[]; nextPageToken?: string }>(
        `https://mybusinessbusinessinformation.googleapis.com/v1/${account}/locations?pageSize=100&readMask=${readMask}${pageToken ? `&pageToken=${pageToken}` : ""}`,
      );
      for (const l of r.locations ?? []) {
        out.push({
          name: l.name,
          title: l.title,
          primaryCategory: l.categories?.primaryCategory?.displayName,
          additionalCategories: (l.categories?.additionalCategories ?? []).map((c: any) => c.displayName),
          address: (l.storefrontAddress?.addressLines ?? []).join(", ") || undefined,
          city: l.storefrontAddress?.locality,
          country: l.storefrontAddress?.regionCode,
          phone: l.phoneNumbers?.primaryPhone,
          websiteUrl: l.websiteUri,
          description: l.profile?.description,
          hasHours: Boolean(l.regularHours?.periods?.length),
          hasSpecialHours: Boolean(l.specialHours?.specialHourPeriods?.length),
          verified: Boolean(l.metadata?.hasVoiceOfMerchant),
          hasGoogleUpdates: Boolean(l.metadata?.hasGoogleUpdated),
          placeId: l.metadata?.placeId,
          mapsUri: l.metadata?.mapsUri,
          newReviewUri: l.metadata?.newReviewUri,
          openStatus: l.openInfo?.status,
          regularHours: hoursFromGoogle(l.regularHours),
          specialHours: specialFromGoogle(l.specialHours),
        });
      }
      pageToken = r.nextPageToken ?? "";
    } while (pageToken);
    return out;
  }

  async listReviews(account: string, location: string): Promise<GbpReview[]> {
    const out: GbpReview[] = [];
    let pageToken = "";
    do {
      const r = await this.call<{ reviews?: Record<string, any>[]; nextPageToken?: string }>(
        `https://mybusiness.googleapis.com/v4/${account}/${location}/reviews?pageSize=50${pageToken ? `&pageToken=${pageToken}` : ""}`,
      );
      for (const v of r.reviews ?? []) {
        out.push({
          reviewId: v.reviewId,
          name: v.name,
          reviewer: v.reviewer?.displayName ?? "Google user",
          starRating: STAR[v.starRating] ?? 0,
          comment: v.comment ?? "",
          createTime: v.createTime,
          reply: v.reviewReply?.comment,
        });
      }
      pageToken = r.nextPageToken ?? "";
    } while (pageToken && out.length < 500);
    return out;
  }

  async replyToReview(reviewName: string, comment: string): Promise<void> {
    await this.call(`https://mybusiness.googleapis.com/v4/${reviewName}/reply`, {
      method: "PUT",
      body: JSON.stringify({ comment }),
    });
  }

  async uploadPhoto(account: string, location: string, photo: PublishPhoto): Promise<string> {
    const r = await this.call<{ name: string }>(`https://mybusiness.googleapis.com/v4/${account}/${location}/media`, {
      method: "POST",
      body: JSON.stringify({
        mediaFormat: "PHOTO",
        locationAssociation: { category: photo.category ?? "ADDITIONAL" },
        sourceUrl: photo.sourceUrl,
      }),
    });
    return r.name;
  }

  async createPost(account: string, location: string, post: PublishPost): Promise<string> {
    const r = await this.call<{ name: string }>(`https://mybusiness.googleapis.com/v4/${account}/${location}/localPosts`, {
      method: "POST",
      body: JSON.stringify({
        languageCode: post.languageCode,
        summary: post.summary,
        topicType: post.topicType,
        media: post.mediaUrls.map((sourceUrl) => ({ mediaFormat: "PHOTO", sourceUrl })),
        ...(post.ctaType ? { callToAction: { actionType: post.ctaType, url: post.ctaUrl } } : {}),
      }),
    });
    return r.name;
  }

  async fetchDailyMetrics(location: string, start: string, end: string): Promise<DailyMetricValue[]> {
    const [s, e] = [toDate(start), toDate(end)];
    const q = new URLSearchParams();
    for (const m of DAILY_METRICS) q.append("dailyMetrics", m);
    q.set("dailyRange.startDate.year", String(s.year)); q.set("dailyRange.startDate.month", String(s.month)); q.set("dailyRange.startDate.day", String(s.day));
    q.set("dailyRange.endDate.year", String(e.year)); q.set("dailyRange.endDate.month", String(e.month)); q.set("dailyRange.endDate.day", String(e.day));
    const r = await this.call<{ multiDailyMetricTimeSeries?: any[] }>(
      `https://businessprofileperformance.googleapis.com/v1/${location}:fetchMultiDailyMetricsTimeSeries?${q}`,
    );
    const out: DailyMetricValue[] = [];
    for (const multi of r.multiDailyMetricTimeSeries ?? []) {
      for (const series of multi.dailyMetricTimeSeries ?? []) {
        for (const dv of series.timeSeries?.datedValues ?? []) {
          out.push({ date: ymd(dv.date), metric: series.dailyMetric, value: Number(dv.value ?? 0) });
        }
      }
    }
    return out;
  }

  async fetchSearchKeywords(location: string, year: number, month: number): Promise<SearchKeywordCount[]> {
    const out: SearchKeywordCount[] = [];
    let pageToken = "";
    do {
      const q = new URLSearchParams({
        "monthlyRange.startMonth.year": String(year), "monthlyRange.startMonth.month": String(month),
        "monthlyRange.endMonth.year": String(year), "monthlyRange.endMonth.month": String(month), pageSize: "100",
      });
      if (pageToken) q.set("pageToken", pageToken);
      const r = await this.call<{ searchKeywordsCounts?: any[]; nextPageToken?: string }>(
        `https://businessprofileperformance.googleapis.com/v1/${location}/searchkeywords/impressions/monthly?${q}`,
      );
      for (const k of r.searchKeywordsCounts ?? []) {
        out.push({
          keyword: k.searchKeyword,
          impressions: k.insightsValue?.value !== undefined ? Number(k.insightsValue.value) : undefined,
          threshold: k.insightsValue?.threshold !== undefined ? Number(k.insightsValue.threshold) : undefined,
        });
      }
      pageToken = r.nextPageToken ?? "";
    } while (pageToken && out.length < 1000);
    return out;
  }

  async updateLocation(location: string, patch: LocationPatch): Promise<void> {
    const body: Record<string, unknown> = {};
    const mask: string[] = [];
    if (patch.description !== undefined) { body.profile = { description: patch.description }; mask.push("profile.description"); }
    if (patch.phone !== undefined) { body.phoneNumbers = { primaryPhone: patch.phone }; mask.push("phoneNumbers.primaryPhone"); }
    if (patch.websiteUrl !== undefined) { body.websiteUri = patch.websiteUrl; mask.push("websiteUri"); }
    if (patch.regularHours !== undefined) { body.regularHours = hoursToGoogle(patch.regularHours); mask.push("regularHours"); }
    if (patch.specialHours !== undefined) { body.specialHours = specialToGoogle(patch.specialHours); mask.push("specialHours"); }
    if (patch.openStatus !== undefined) { body.openInfo = { status: patch.openStatus }; mask.push("openInfo.status"); }
    if (!mask.length) return;
    await this.call(`https://mybusinessbusinessinformation.googleapis.com/v1/${location}?updateMask=${mask.join(",")}`, {
      method: "PATCH",
      body: JSON.stringify(body),
    });
  }

  async setBookingLink(location: string, uri: string): Promise<void> {
    const base = `https://mybusinessplaceactions.googleapis.com/v1/${location}/placeActionLinks`;
    const r = await this.call<{ placeActionLinks?: any[] }>(`${base}?filter=${encodeURIComponent('placeActionType=APPOINTMENT')}`);
    const existing = (r.placeActionLinks ?? []).find((l) => l.isEditable && l.placeActionType === "APPOINTMENT");
    if (existing) {
      await this.call(`https://mybusinessplaceactions.googleapis.com/v1/${existing.name}?updateMask=uri`, { method: "PATCH", body: JSON.stringify({ uri }) });
    } else {
      await this.call(base, { method: "POST", body: JSON.stringify({ uri, placeActionType: "APPOINTMENT" }) });
    }
  }
}

/** Sample data for demo mode. Deterministic so screenshots and tests are stable. */
export class DemoGbpClient implements GbpClient {
  async listAccounts(): Promise<GbpAccount[]> {
    return [{ name: "accounts/demo", accountName: "Demo Group", type: "LOCATION_GROUP" }];
  }
  async listLocations(): Promise<GbpLocation[]> {
    return DEMO_LOCATIONS;
  }
  async listReviews(_a: string, location: string): Promise<GbpReview[]> {
    const i = DEMO_LOCATIONS.findIndex((l) => l.name === location);
    return DEMO_REVIEWS.filter((_, k) => k % DEMO_LOCATIONS.length === i).map((r, k) => ({
      ...r,
      reviewId: `${location.split("/")[1]}-${k}`,
      name: `accounts/demo/${location}/reviews/${location.split("/")[1]}-${k}`,
    }));
  }
  async replyToReview(): Promise<void> {}
  async uploadPhoto(_a: string, location: string): Promise<string> {
    return `${location}/media/demo-${Date.now()}`;
  }
  async createPost(_a: string, location: string): Promise<string> {
    return `${location}/localPosts/demo-${Date.now()}`;
  }
  async fetchDailyMetrics(location: string, start: string, end: string): Promise<DailyMetricValue[]> {
    return demoDailyMetrics(location, start, end);
  }
  async fetchSearchKeywords(location: string, year: number, month: number): Promise<SearchKeywordCount[]> {
    return demoSearchKeywords(location, year, month);
  }
  async updateLocation(): Promise<void> {}
  async setBookingLink(): Promise<void> {}
}

// --- deterministic demo performance data -------------------------------------------------

function hash(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return (h >>> 0) / 4294967295;
}

const DEMO_BASE: Partial<Record<DailyMetric, number>> = {
  BUSINESS_IMPRESSIONS_MOBILE_SEARCH: 95, BUSINESS_IMPRESSIONS_DESKTOP_SEARCH: 30, BUSINESS_IMPRESSIONS_MOBILE_MAPS: 120,
  BUSINESS_IMPRESSIONS_DESKTOP_MAPS: 18, CALL_CLICKS: 6, BUSINESS_DIRECTION_REQUESTS: 9, WEBSITE_CLICKS: 7,
  BUSINESS_CONVERSATIONS: 0, BUSINESS_BOOKINGS: 1.2, BUSINESS_FOOD_ORDERS: 0, BUSINESS_FOOD_MENU_CLICKS: 0,
};

export function demoDailyMetrics(location: string, start: string, end: string): DailyMetricValue[] {
  const out: DailyMetricValue[] = [];
  const size = 0.5 + hash(location) * 1.2; // each branch has its own size
  for (let t = Date.parse(`${start}T00:00:00Z`); t <= Date.parse(`${end}T00:00:00Z`); t += 86_400_000) {
    const d = new Date(t);
    const date = d.toISOString().slice(0, 10);
    const weekday = d.getUTCDay();
    const weekly = weekday === 5 ? 0.6 : weekday === 6 ? 0.85 : 1.05; // quieter Friday/Saturday
    const growth = 1 + (t - Date.UTC(2025, 0, 1)) / (86_400_000 * 900);
    for (const metric of DAILY_METRICS) {
      const base = DEMO_BASE[metric] ?? 0;
      if (!base) continue;
      const noise = 0.7 + hash(`${location}|${date}|${metric}`) * 0.6;
      out.push({ date, metric, value: Math.round(base * size * weekly * growth * noise) });
    }
  }
  return out;
}

const DEMO_TERMS = [
  "dentist", "dentist near me", "dental clinic", "teeth whitening", "invisalign", "dental implants", "emergency dentist",
  "orthodontist", "teeth cleaning", "cosmetic dentist", "root canal", "kids dentist", "dentist open now", "veneers",
  "عيادة اسنان", "دكتور اسنان قريب", "تبييض الاسنان", "تقويم الاسنان", "زراعة الاسنان",
];

export function demoSearchKeywords(location: string, year: number, month: number): SearchKeywordCount[] {
  const tag = `${year}-${month}`;
  const size = 0.5 + hash(location) * 1.2;
  const branch = DEMO_LOCATIONS.find((l) => l.name === location);
  const terms = [...DEMO_TERMS, ...(branch ? [`bloom dental ${branch.city?.toLowerCase()}`, `dentist ${branch.city?.toLowerCase()}`, `best dentist in ${branch.city?.toLowerCase()}`] : [])];
  return terms
    .map((keyword, i) => {
      const v = Math.round((420 / (i + 1.5)) * size * (0.75 + hash(`${location}|${tag}|${keyword}`) * 0.5));
      return v >= 15 ? { keyword, impressions: v } : { keyword, threshold: 15 };
    })
    .sort((a, b) => (b.impressions ?? 0) - (a.impressions ?? 0));
}

const DEMO_HOURS: HoursPeriod[] = ["SUNDAY", "MONDAY", "TUESDAY", "WEDNESDAY", "THURSDAY", "SATURDAY"].map((day) => ({ day: day as Weekday, open: "09:00", close: "21:00" }));
const demoMeta = (id: string) => ({
  placeId: `ChIJdemo${id}`,
  mapsUri: `https://maps.google.com/maps?cid=${id}`,
  newReviewUri: `https://search.google.com/local/writereview?placeid=ChIJdemo${id}`,
  openStatus: "OPEN",
});
const DEMO_LOCATIONS: GbpLocation[] = ([
  { name: "locations/1001", title: "Bloom Dental Clinic - Downtown", primaryCategory: "Dentist", additionalCategories: ["Cosmetic dentist"], address: "12 Sheikh Zayed Rd", city: "Dubai", country: "AE", phone: "+971 4 000 0001", websiteUrl: "https://example.com", description: "Family and cosmetic dentistry in Downtown Dubai.", hasHours: true, hasSpecialHours: false, verified: true, hasGoogleUpdates: false },
  { name: "locations/1002", title: "Bloom Dental Clinic - Marina", primaryCategory: "Dentist", additionalCategories: [], address: "Marina Walk", city: "Dubai", country: "AE", phone: "+971 4 000 0002", hasHours: true, hasSpecialHours: false, verified: true, hasGoogleUpdates: true },
  { name: "locations/1003", title: "Bloom Dental Clinic - Riyadh", primaryCategory: "Dentist", additionalCategories: ["Orthodontist", "Dental implants periodontist"], address: "King Fahd Rd", city: "Riyadh", country: "SA", phone: "+966 11 000 0003", websiteUrl: "https://example.com/riyadh", description: "عيادة أسنان متكاملة في الرياض: تقويم، زراعة، وتجميل الأسنان. نخدم العائلات منذ ٢٠١٥ بأحدث التقنيات وفريق متخصص.", hasHours: true, hasSpecialHours: true, verified: true, hasGoogleUpdates: false },
  { name: "locations/1004", title: "Bloom Dental Clinic - New Cairo", primaryCategory: "Dentist", additionalCategories: [], address: "90th Street", city: "Cairo", country: "EG", hasHours: false, hasSpecialHours: false, verified: false, hasGoogleUpdates: false },
  { name: "locations/1005", title: "Bloom Dental Clinic - London", primaryCategory: "Dentist", additionalCategories: ["Emergency dental service"], address: "221 Baker St", city: "London", country: "GB", phone: "+44 20 0000 0005", websiteUrl: "https://example.com/london", description: "Private dental practice in Marylebone offering check-ups, hygiene, whitening and Invisalign.", hasHours: true, hasSpecialHours: false, verified: true, hasGoogleUpdates: false },
] as GbpLocation[]).map((l) => ({
  ...demoMeta(l.name.split("/")[1]),
  ...l,
  regularHours: l.hasHours ? DEMO_HOURS : [],
  specialHours: l.hasSpecialHours ? [{ date: "2026-12-02", closed: true }] : [],
}));

const now = Date.UTC(2026, 10, 28);
const h = (hours: number) => new Date(now - hours * 3_600_000).toISOString();
const DEMO_REVIEWS: Omit<GbpReview, "reviewId" | "name">[] = [
  { reviewer: "Sarah Johnson", starRating: 5, comment: "Dr. Lina was amazing, painless cleaning and super friendly staff!", createTime: h(2) },
  { reviewer: "Ahmed Hassan", starRating: 2, comment: "We waited 45 minutes past our appointment time. Nobody apologised.", createTime: h(5) },
  { reviewer: "محمد العتيبي", starRating: 5, comment: "خدمة ممتازة وتعامل راقي، أنصح بالعيادة بشدة", createTime: h(9) },
  { reviewer: "Mona Adel", starRating: 1, comment: "Very expensive and they charged me for an x-ray I never had. I want a refund.", createTime: h(20) },
  { reviewer: "James Carter", starRating: 4, comment: "Good experience. Are you open on Sundays?", createTime: h(26) },
  { reviewer: "Fatima Zahra", starRating: 5, comment: "", createTime: h(30) },
  { reviewer: "Omar Khaled", starRating: 3, comment: "Treatment was fine but the receptionist was rude on the phone.", createTime: h(40) },
  { reviewer: "Emily Brown", starRating: 5, comment: "Best whitening result I've had. Booking online was easy.", createTime: h(52) },
  { reviewer: "نورة السبيعي", starRating: 2, comment: "انتظار طويل جداً رغم الحجز المسبق", createTime: h(60) },
  { reviewer: "Daniel Lee", starRating: 5, comment: "Emergency appointment same day, thank you so much!", createTime: h(75) },
  { reviewer: "Yasmin Nabil", starRating: 4, comment: "How much is Invisalign? Couldn't find prices on the website.", createTime: h(80) },
  { reviewer: "Karim Mostafa", starRating: 1, comment: "I will call my lawyer, the implant failed after two weeks.", createTime: h(96) },
];

export function gbpClientFor(opts: { demoMode: boolean; encryptedRefreshToken?: string | null }): GbpClient {
  if (opts.demoMode || !opts.encryptedRefreshToken) return new DemoGbpClient();
  return new LiveGbpClient(opts.encryptedRefreshToken);
}
