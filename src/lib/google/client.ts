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
    const readMask = "name,title,categories,storefrontAddress,phoneNumbers,websiteUri,profile,regularHours,specialHours,metadata";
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
}

const DEMO_LOCATIONS: GbpLocation[] = [
  { name: "locations/1001", title: "Bloom Dental Clinic - Downtown", primaryCategory: "Dentist", additionalCategories: ["Cosmetic dentist"], address: "12 Sheikh Zayed Rd", city: "Dubai", country: "AE", phone: "+971 4 000 0001", websiteUrl: "https://example.com", description: "Family and cosmetic dentistry in Downtown Dubai.", hasHours: true, hasSpecialHours: false, verified: true, hasGoogleUpdates: false },
  { name: "locations/1002", title: "Bloom Dental Clinic - Marina", primaryCategory: "Dentist", additionalCategories: [], address: "Marina Walk", city: "Dubai", country: "AE", phone: "+971 4 000 0002", hasHours: true, hasSpecialHours: false, verified: true, hasGoogleUpdates: true },
  { name: "locations/1003", title: "Bloom Dental Clinic - Riyadh", primaryCategory: "Dentist", additionalCategories: ["Orthodontist", "Dental implants periodontist"], address: "King Fahd Rd", city: "Riyadh", country: "SA", phone: "+966 11 000 0003", websiteUrl: "https://example.com/riyadh", description: "عيادة أسنان متكاملة في الرياض: تقويم، زراعة، وتجميل الأسنان. نخدم العائلات منذ ٢٠١٥ بأحدث التقنيات وفريق متخصص.", hasHours: true, hasSpecialHours: true, verified: true, hasGoogleUpdates: false },
  { name: "locations/1004", title: "Bloom Dental Clinic - New Cairo", primaryCategory: "Dentist", additionalCategories: [], address: "90th Street", city: "Cairo", country: "EG", hasHours: false, hasSpecialHours: false, verified: false, hasGoogleUpdates: false },
  { name: "locations/1005", title: "Bloom Dental Clinic - London", primaryCategory: "Dentist", additionalCategories: ["Emergency dental service"], address: "221 Baker St", city: "London", country: "GB", phone: "+44 20 0000 0005", websiteUrl: "https://example.com/london", description: "Private dental practice in Marylebone offering check-ups, hygiene, whitening and Invisalign.", hasHours: true, hasSpecialHours: false, verified: true, hasGoogleUpdates: false },
];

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
