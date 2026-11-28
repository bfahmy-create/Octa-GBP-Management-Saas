/* eslint-disable @typescript-eslint/no-explicit-any -- Google API responses are loosely typed JSON; fields are read defensively. */
// The rest of the Business Profile surface beyond reviews/posts/performance:
// categories, attributes (including social profile links), photos, food menus, action links
// (book, order, reserve...), verification and Voice of Merchant, instant notifications
// (Pub/Sub), Google-suggested edits and creating new locations.
// LiveProfileApi calls Google; DemoProfileApi returns realistic sample data.

import { randomUUID } from "node:crypto";
import { LiveGbpClient, hoursFromGoogle, moneyFromGoogle, moneyToGoogle } from "./client";
import type {
  ActionLink, ActionLinkType, AttributeMeta, AttributeValue, Category, CategoryDetails, FoodMenu, GoogleSuggestion,
  MediaItem, NewLocationInput, VerificationMethod, VerificationOption, Verification, VoiceOfMerchant,
} from "./types";
import { NOTIFICATION_TYPES } from "./types";

const BI = "https://mybusinessbusinessinformation.googleapis.com/v1";
const V4 = "https://mybusiness.googleapis.com/v4";
const PA = "https://mybusinessplaceactions.googleapis.com/v1";
const VER = "https://mybusinessverifications.googleapis.com/v1";
const NOTI = "https://mybusinessnotifications.googleapis.com/v1";

export interface ProfileApi {
  searchCategories(query: string, regionCode: string, languageCode: string): Promise<Category[]>;
  categoryDetails(ids: string[], regionCode: string, languageCode: string): Promise<CategoryDetails[]>;
  attributeMeta(location: string, languageCode: string): Promise<AttributeMeta[]>;
  getAttributes(location: string): Promise<AttributeValue[]>;
  /** Writes the given attributes. Ids in `changed` that are missing from `values` are cleared on Google. */
  updateAttributes(location: string, values: AttributeValue[], changed: string[]): Promise<void>;
  listMedia(account: string, location: string): Promise<MediaItem[]>;
  uploadMedia(account: string, location: string, file: { bytes: Uint8Array; contentType: string } | { url: string }, category: string, description?: string): Promise<MediaItem>;
  setMediaCategory(name: string, category: string): Promise<void>;
  deleteMedia(name: string): Promise<void>;
  getFoodMenus(account: string, location: string): Promise<FoodMenu[]>;
  updateFoodMenus(account: string, location: string, menus: FoodMenu[], languageCode: string): Promise<void>;
  listActionLinks(location: string): Promise<ActionLink[]>;
  /** Makes the editable links on Google match `links` (one per type): creates, updates and deletes. */
  saveActionLinks(location: string, links: ActionLink[]): Promise<void>;
  voiceOfMerchant(location: string): Promise<VoiceOfMerchant>;
  verificationOptions(location: string, languageCode: string): Promise<VerificationOption[]>;
  listVerifications(location: string): Promise<Verification[]>;
  startVerification(location: string, option: VerificationOption, languageCode: string): Promise<Verification>;
  completeVerification(verificationName: string, pin: string): Promise<void>;
  /** Points the account's notifications at a Pub/Sub topic (null turns them off). */
  setNotifications(account: string, topic: string | null): Promise<void>;
  googleSuggestions(location: string, ours: Record<string, string>): Promise<GoogleSuggestion[]>;
  createLocation(account: string, input: NewLocationInput): Promise<string>;
}

// --- converters shared with tests -------------------------------------------------------

export function attributeFromGoogle(a: any): AttributeValue {
  const id = String(a.name).replace(/^.*?(attributes\/)/, "attributes/");
  const type = a.valueType as AttributeValue["type"];
  if (type === "BOOL") return { id, type, bool: Boolean(a.values?.[0]) };
  if (type === "ENUM") return { id, type, enumValue: a.values?.[0] };
  if (type === "URL") return { id, type, uris: (a.uriValues ?? []).map((u: any) => u.uri) };
  return { id, type: "REPEATED_ENUM", set: a.repeatedEnumValue?.setValues ?? [] };
}
export function attributeToGoogle(v: AttributeValue, allOptions: string[] = []) {
  if (v.type === "BOOL") return { name: v.id, valueType: v.type, values: [Boolean(v.bool)] };
  if (v.type === "ENUM") return { name: v.id, valueType: v.type, values: [v.enumValue] };
  if (v.type === "URL") return { name: v.id, valueType: v.type, uriValues: (v.uris ?? []).map((uri) => ({ uri })) };
  const set = v.set ?? [];
  return { name: v.id, valueType: v.type, repeatedEnumValue: { setValues: set, unsetValues: allOptions.filter((o) => !set.includes(o)) } };
}

function label(labels: any[] | undefined) {
  const l = labels?.[0] ?? {};
  return { name: l.displayName ?? "", description: l.description || undefined };
}
const toLabel = (name: string, description: string | undefined, languageCode: string) => [{ displayName: name, ...(description ? { description } : {}), languageCode }];

export function foodMenusFromGoogle(menus: any[] | undefined): FoodMenu[] {
  return (menus ?? []).map((m) => ({
    ...label(m.labels),
    sourceUrl: m.sourceUrl,
    cuisines: m.cuisines ?? [],
    sections: (m.sections ?? []).map((s: any) => ({
      ...label(s.labels),
      items: (s.items ?? []).map((i: any) => ({
        ...label(i.labels),
        price: moneyFromGoogle(i.attributes?.price),
        dietary: i.attributes?.dietaryRestriction ?? [],
        spiciness: i.attributes?.spiciness,
      })),
    })),
  }));
}
export function foodMenusToGoogle(menus: FoodMenu[], languageCode: string) {
  return menus.map((m) => ({
    labels: toLabel(m.name, m.description, languageCode),
    ...(m.sourceUrl ? { sourceUrl: m.sourceUrl } : {}),
    ...(m.cuisines.length ? { cuisines: m.cuisines } : {}),
    sections: m.sections.map((s) => ({
      labels: toLabel(s.name, s.description, languageCode),
      items: s.items.map((i) => ({
        labels: toLabel(i.name, i.description, languageCode),
        attributes: {
          ...(i.price ? { price: moneyToGoogle(i.price) } : {}),
          ...(i.dietary.length ? { dietaryRestriction: i.dietary } : {}),
          ...(i.spiciness ? { spiciness: i.spiciness } : {}),
        },
      })),
    })),
  }));
}

function mediaFromGoogle(m: any, source: MediaItem["source"]): MediaItem {
  return {
    name: m.name,
    source,
    format: m.mediaFormat === "VIDEO" ? "VIDEO" : "PHOTO",
    category: m.locationAssociation?.category,
    url: m.googleUrl ?? m.sourceUrl,
    thumbnailUrl: m.thumbnailUrl,
    description: m.description,
    createTime: m.createTime,
  };
}

function vomFromGoogle(v: any): VoiceOfMerchant {
  const next: VoiceOfMerchant["next"] = v.verify
    ? v.verify.hasPendingVerification ? "PENDING_VERIFICATION" : "VERIFY"
    : v.waitForVoiceOfMerchant ? "WAIT"
    : v.resolveOwnershipConflict ? "RESOLVE_OWNERSHIP_CONFLICT"
    : v.complyWithGuidelines ? "COMPLY_WITH_GUIDELINES"
    : undefined;
  return { hasVoiceOfMerchant: Boolean(v.hasVoiceOfMerchant), hasBusinessAuthority: Boolean(v.hasBusinessAuthority), next, reason: v.complyWithGuidelines?.recommendationReason };
}

/** Maps Google's diffMask field paths to our field names and string values. */
const SUGGESTION_FIELDS: Record<string, { field: string; read: (l: any) => string }> = {
  title: { field: "title", read: (l) => l.title ?? "" },
  phoneNumbers: { field: "phone", read: (l) => l.phoneNumbers?.primaryPhone ?? "" },
  websiteUri: { field: "websiteUrl", read: (l) => l.websiteUri ?? "" },
  profile: { field: "description", read: (l) => l.profile?.description ?? "" },
  storefrontAddress: { field: "address", read: (l) => (l.storefrontAddress?.addressLines ?? []).join(", ") },
  categories: { field: "primaryCategory", read: (l) => l.categories?.primaryCategory?.displayName ?? "" },
  regularHours: { field: "regularHours", read: (l) => hoursFromGoogle(l.regularHours).map((p) => `${p.day.slice(0, 3)} ${p.open}-${p.close}`).join(", ") },
};

// --- live --------------------------------------------------------------------------------

export class LiveProfileApi implements ProfileApi {
  constructor(private c: LiveGbpClient) {}

  async searchCategories(query: string, regionCode: string, languageCode: string): Promise<Category[]> {
    const q = new URLSearchParams({ regionCode, languageCode, view: "BASIC", pageSize: "20", filter: `displayName=${query}` });
    const r = await this.c.request<{ categories?: any[] }>(`${BI}/categories?${q}`);
    return (r.categories ?? []).map((c) => ({ id: c.name, name: c.displayName }));
  }

  async categoryDetails(ids: string[], regionCode: string, languageCode: string): Promise<CategoryDetails[]> {
    if (!ids.length) return [];
    const q = new URLSearchParams({ regionCode, languageCode, view: "FULL" });
    for (const id of ids) q.append("names", id);
    const r = await this.c.request<{ categories?: any[] }>(`${BI}/categories:batchGet?${q}`);
    return (r.categories ?? []).map((c) => ({
      id: c.name,
      name: c.displayName,
      serviceTypes: (c.serviceTypes ?? []).map((s: any) => ({ id: s.serviceTypeId, name: s.displayName })),
      moreHoursTypes: (c.moreHoursTypes ?? []).map((h: any) => ({ id: h.hoursTypeId, name: h.localizedDisplayName ?? h.displayName })),
    }));
  }

  async attributeMeta(location: string, languageCode: string): Promise<AttributeMeta[]> {
    const out: AttributeMeta[] = [];
    let pageToken = "";
    do {
      const q = new URLSearchParams({ parent: location, languageCode, pageSize: "200" });
      if (pageToken) q.set("pageToken", pageToken);
      const r = await this.c.request<{ attributeMetadata?: any[]; nextPageToken?: string }>(`${BI}/attributes?${q}`);
      for (const a of r.attributeMetadata ?? []) {
        if (a.deprecated) continue;
        out.push({
          id: a.parent, name: a.displayName ?? a.parent, group: a.groupDisplayName ?? "", type: a.valueType, repeatable: Boolean(a.repeatable),
          options: (a.valueMetadata ?? []).map((v: any) => ({ value: String(v.value), name: v.displayName ?? String(v.value) })),
        });
      }
      pageToken = r.nextPageToken ?? "";
    } while (pageToken);
    return out;
  }

  async getAttributes(location: string): Promise<AttributeValue[]> {
    const r = await this.c.request<{ attributes?: any[] }>(`${BI}/${location}/attributes`);
    return (r.attributes ?? []).map(attributeFromGoogle);
  }

  async updateAttributes(location: string, values: AttributeValue[], changed: string[]): Promise<void> {
    if (!changed.length) return;
    const meta = values.some((v) => v.type === "REPEATED_ENUM") ? await this.attributeMeta(location, "en") : [];
    const body = {
      name: `${location}/attributes`,
      attributes: values.filter((v) => changed.includes(v.id)).map((v) => attributeToGoogle(v, meta.find((m) => m.id === v.id)?.options.map((o) => o.value))),
    };
    await this.c.request(`${BI}/${location}/attributes?attributeMask=${changed.map(encodeURIComponent).join(",")}`, { method: "PATCH", body: JSON.stringify(body) });
  }

  async listMedia(account: string, location: string): Promise<MediaItem[]> {
    const out: MediaItem[] = [];
    for (const [path, source] of [["media", "OWNER"], ["media/customers", "CUSTOMER"]] as const) {
      let pageToken = "";
      do {
        const r = await this.c.request<{ mediaItems?: any[]; nextPageToken?: string }>(`${V4}/${account}/${location}/${path}?pageSize=100${pageToken ? `&pageToken=${pageToken}` : ""}`);
        out.push(...(r.mediaItems ?? []).map((m) => mediaFromGoogle(m, source)));
        pageToken = r.nextPageToken ?? "";
      } while (pageToken && out.length < 1000);
    }
    return out;
  }

  async uploadMedia(account: string, location: string, file: { bytes: Uint8Array; contentType: string } | { url: string }, category: string, description?: string): Promise<MediaItem> {
    const base = `${V4}/${account}/${location}/media`;
    const format = "url" in file ? (/\.(mp4|mov)(\?|$)/i.test(file.url) ? "VIDEO" : "PHOTO") : file.contentType.startsWith("video/") ? "VIDEO" : "PHOTO";
    let source: Record<string, unknown>;
    if ("url" in file) {
      source = { sourceUrl: file.url };
    } else {
      // Three-step upload: reserve a slot, send the bytes, then create the media item.
      const ref = await this.c.request<{ resourceName: string }>(`${base}:startUpload`, { method: "POST", body: "{}" });
      await this.c.request(`https://mybusiness.googleapis.com/upload/v1/media/${ref.resourceName}?upload_type=media`, {
        method: "POST",
        headers: { "content-type": file.contentType },
        body: file.bytes as unknown as BodyInit,
      });
      source = { dataRef: { resourceName: ref.resourceName } };
    }
    const m = await this.c.request<any>(base, {
      method: "POST",
      body: JSON.stringify({ mediaFormat: format, locationAssociation: { category }, ...(description ? { description } : {}), ...source }),
    });
    return mediaFromGoogle(m, "OWNER");
  }

  async setMediaCategory(name: string, category: string): Promise<void> {
    await this.c.request(`${V4}/${name}?updateMask=locationAssociation`, { method: "PATCH", body: JSON.stringify({ locationAssociation: { category } }) });
  }

  async deleteMedia(name: string): Promise<void> {
    await this.c.request(`${V4}/${name}`, { method: "DELETE" });
  }

  async getFoodMenus(account: string, location: string): Promise<FoodMenu[]> {
    const r = await this.c.request<{ menus?: any[] }>(`${V4}/${account}/${location}/foodMenus`);
    return foodMenusFromGoogle(r.menus);
  }

  async updateFoodMenus(account: string, location: string, menus: FoodMenu[], languageCode: string): Promise<void> {
    await this.c.request(`${V4}/${account}/${location}/foodMenus?updateMask=menus`, {
      method: "PATCH",
      body: JSON.stringify({ name: `${account}/${location}/foodMenus`, menus: foodMenusToGoogle(menus, languageCode) }),
    });
  }

  private async rawActionLinks(location: string): Promise<any[]> {
    const r = await this.c.request<{ placeActionLinks?: any[] }>(`${PA}/${location}/placeActionLinks`);
    return r.placeActionLinks ?? [];
  }

  async listActionLinks(location: string): Promise<ActionLink[]> {
    return (await this.rawActionLinks(location))
      .filter((l) => l.isEditable)
      .map((l) => ({ type: l.placeActionType as ActionLinkType, uri: l.uri }));
  }

  async saveActionLinks(location: string, links: ActionLink[]): Promise<void> {
    const existing = (await this.rawActionLinks(location)).filter((l) => l.isEditable);
    for (const want of links) {
      const have = existing.find((l) => l.placeActionType === want.type);
      if (!have) await this.c.request(`${PA}/${location}/placeActionLinks`, { method: "POST", body: JSON.stringify({ uri: want.uri, placeActionType: want.type }) });
      else if (have.uri !== want.uri) await this.c.request(`${PA}/${have.name}?updateMask=uri`, { method: "PATCH", body: JSON.stringify({ uri: want.uri }) });
    }
    for (const have of existing) {
      if (!links.some((l) => l.type === have.placeActionType)) await this.c.request(`${PA}/${have.name}`, { method: "DELETE" });
    }
  }

  async voiceOfMerchant(location: string): Promise<VoiceOfMerchant> {
    return vomFromGoogle(await this.c.request<any>(`${VER}/${location}/VoiceOfMerchantState`));
  }

  async verificationOptions(location: string, languageCode: string): Promise<VerificationOption[]> {
    const r = await this.c.request<{ options?: any[] }>(`${VER}/${location}:fetchVerificationOptions`, { method: "POST", body: JSON.stringify({ languageCode }) });
    return (r.options ?? []).map((o) => ({
      method: o.verificationMethod as VerificationMethod,
      detail: o.phoneNumber ?? (o.emailData ? `${o.emailData.user}@${o.emailData.domain}` : undefined) ?? (o.addressData ? [o.addressData.business, ...(o.addressData.address?.addressLines ?? []), o.addressData.address?.locality].filter(Boolean).join(", ") : undefined) ?? o.announcement,
    }));
  }

  async listVerifications(location: string): Promise<Verification[]> {
    const r = await this.c.request<{ verifications?: any[] }>(`${VER}/${location}/verifications`);
    return (r.verifications ?? []).map((v) => ({ name: v.name, method: v.method, state: v.state, createTime: v.createTime }));
  }

  async startVerification(location: string, option: VerificationOption, languageCode: string): Promise<Verification> {
    const body: Record<string, unknown> = { method: option.method, languageCode };
    if ((option.method === "SMS" || option.method === "PHONE_CALL") && option.detail) body.phoneNumber = option.detail;
    if (option.method === "EMAIL" && option.detail) body.emailAddress = option.detail;
    const r = await this.c.request<{ verification: any }>(`${VER}/${location}:verify`, { method: "POST", body: JSON.stringify(body) });
    return { name: r.verification.name, method: r.verification.method, state: r.verification.state, createTime: r.verification.createTime };
  }

  async completeVerification(verificationName: string, pin: string): Promise<void> {
    await this.c.request(`${VER}/${verificationName}:complete`, { method: "POST", body: JSON.stringify({ pin }) });
  }

  async setNotifications(account: string, topic: string | null): Promise<void> {
    await this.c.request(`${NOTI}/${account}/notificationSetting?updateMask=pubsubTopic,notificationTypes`, {
      method: "PATCH",
      body: JSON.stringify({ name: `${account}/notificationSetting`, pubsubTopic: topic ?? "", notificationTypes: topic ? NOTIFICATION_TYPES : [] }),
    });
  }

  async googleSuggestions(location: string, ours: Record<string, string>): Promise<GoogleSuggestion[]> {
    const readMask = "title,phoneNumbers,websiteUri,profile,storefrontAddress,categories,regularHours";
    const r = await this.c.request<{ location?: any; diffMask?: string }>(`${BI}/${location}:getGoogleUpdated?readMask=${readMask}`);
    const fields = new Set((r.diffMask ?? "").split(",").filter(Boolean).map((p) => p.split(".")[0]));
    const out: GoogleSuggestion[] = [];
    for (const f of fields) {
      const m = SUGGESTION_FIELDS[f];
      if (m) out.push({ field: m.field, ours: ours[m.field] ?? "", google: m.read(r.location ?? {}), ...(f === "regularHours" ? { googleHours: hoursFromGoogle(r.location?.regularHours) } : {}) });
    }
    return out;
  }

  async createLocation(account: string, input: NewLocationInput): Promise<string> {
    const body = {
      title: input.title,
      languageCode: input.languageCode,
      categories: { primaryCategory: { name: input.primaryCategory.id }, additionalCategories: (input.additionalCategories ?? []).map((c) => ({ name: c.id })) },
      ...(input.address ? { storefrontAddress: input.address } : {}),
      ...(input.phone ? { phoneNumbers: { primaryPhone: input.phone } } : {}),
      ...(input.websiteUrl ? { websiteUri: input.websiteUrl } : {}),
    };
    const r = await this.c.request<{ name: string }>(`${BI}/${account}/locations?requestId=${randomUUID()}`, { method: "POST", body: JSON.stringify(body) });
    return r.name;
  }
}

// --- demo --------------------------------------------------------------------------------

const DEMO_CATEGORIES: Category[] = [
  "Dentist", "Cosmetic dentist", "Orthodontist", "Pediatric dentist", "Dental clinic", "Dental implants periodontist", "Emergency dental service", "Endodontist",
  "Cafe", "Coffee shop", "Breakfast restaurant", "Brunch restaurant", "Bakery", "Lebanese restaurant", "Restaurant", "Dessert shop",
  "Beauty salon", "Hair salon", "Gym", "Pharmacy", "Medical clinic", "Physiotherapist", "Real estate agency", "Car repair and maintenance service", "Hotel", "Lawyer",
].map((name) => ({ id: `categories/gcid:${name.toLowerCase().replace(/[^a-z]+/g, "_").replace(/^_|_$/g, "")}`, name }));

const DEMO_SERVICES: Record<string, { id: string; name: string }[]> = {
  "categories/gcid:dentist": [
    { id: "job_type_id:dental_cleaning", name: "Dental cleaning" }, { id: "job_type_id:teeth_whitening", name: "Teeth whitening" },
    { id: "job_type_id:dental_implants", name: "Dental implants" }, { id: "job_type_id:root_canal_therapy", name: "Root canal therapy" },
    { id: "job_type_id:dental_crowns", name: "Dental crowns" }, { id: "job_type_id:veneers", name: "Veneers" },
    { id: "job_type_id:emergency_dental_care", name: "Emergency dental care" }, { id: "job_type_id:tooth_extraction", name: "Tooth extraction" },
  ],
  "categories/gcid:orthodontist": [{ id: "job_type_id:braces", name: "Braces" }, { id: "job_type_id:clear_aligners", name: "Clear aligners" }],
  "categories/gcid:cafe": [],
};
const DEMO_HOURS_TYPES: Record<string, { id: string; name: string }[]> = {
  "categories/gcid:cafe": [{ id: "DELIVERY", name: "Delivery" }, { id: "TAKEOUT", name: "Takeout" }, { id: "BREAKFAST", name: "Breakfast" }, { id: "HAPPY_HOURS", name: "Happy hours" }],
  "categories/gcid:dentist": [{ id: "SENIOR_HOURS", name: "Senior hours" }, { id: "ONLINE_SERVICE_HOURS", name: "Online service hours" }],
};

const bool = (id: string, name: string, group: string): AttributeMeta => ({ id: `attributes/${id}`, name, group, type: "BOOL", repeatable: false, options: [] });
const url = (id: string, name: string, group: string): AttributeMeta => ({ id: `attributes/${id}`, name, group, type: "URL", repeatable: false, options: [] });
const COMMON_ATTRS: AttributeMeta[] = [
  url("url_facebook", "Facebook", "Social profiles"), url("url_instagram", "Instagram", "Social profiles"), url("url_linkedin", "LinkedIn", "Social profiles"),
  url("url_tiktok", "TikTok", "Social profiles"), url("url_twitter", "X (Twitter)", "Social profiles"), url("url_youtube", "YouTube", "Social profiles"), url("url_pinterest", "Pinterest", "Social profiles"),
  bool("has_wheelchair_accessible_entrance", "Wheelchair-accessible entrance", "Accessibility"), bool("has_wheelchair_accessible_parking", "Wheelchair-accessible car park", "Accessibility"),
  bool("has_wheelchair_accessible_restroom", "Wheelchair-accessible toilet", "Accessibility"),
  bool("has_restroom", "Toilets", "Amenities"), bool("has_wifi", "Wi-Fi", "Amenities"),
  bool("pay_credit_card", "Credit cards", "Payments"), bool("pay_debit_card", "Debit cards", "Payments"), bool("pay_mobile_nfc", "NFC mobile payments", "Payments"), bool("pay_cash_only", "Cash only", "Payments"),
  bool("has_parking_free", "Free parking lot", "Parking"), bool("has_parking_paid", "Paid parking lot", "Parking"), bool("has_valet_parking", "Valet parking", "Parking"),
  bool("is_owned_by_women", "Identifies as women-owned", "From the business"),
  bool("welcomes_lgbtq", "LGBTQ+ friendly", "Crowd"),
  { id: "attributes/languages_spoken", name: "Languages spoken", group: "Planning", type: "REPEATED_ENUM", repeatable: true, options: ["Arabic", "English", "French", "Hindi", "Urdu"].map((n) => ({ value: n.toLowerCase(), name: n })) },
];
const DENTAL_ATTRS: AttributeMeta[] = [
  url("url_appointment", "Appointment link", "Links"),
  bool("has_onsite_services", "On-site services", "Service options"), bool("has_online_appointments", "Online appointments", "Service options"),
  bool("requires_appointments", "Appointment required", "Planning"),
  { id: "attributes/accepts_insurance", name: "Insurance accepted", group: "Payments", type: "ENUM", repeatable: false, options: [{ value: "most", name: "Most insurance" }, { value: "some", name: "Some insurance" }, { value: "none", name: "No insurance" }] },
];
const CAFE_ATTRS: AttributeMeta[] = [
  url("url_menu", "Menu link", "Links"), url("url_order_ahead", "Order ahead link", "Links"), url("url_reservations", "Reservations link", "Links"),
  bool("has_dine_in", "Dine-in", "Service options"), bool("has_takeout", "Takeaway", "Service options"), bool("has_delivery", "Delivery", "Service options"), bool("has_curbside_pickup", "Kerbside pickup", "Service options"),
  bool("serves_breakfast", "Breakfast", "Dining options"), bool("serves_brunch", "Brunch", "Dining options"), bool("serves_dessert", "Dessert", "Dining options"),
  bool("serves_coffee", "Coffee", "Offerings"), bool("serves_vegetarian", "Vegetarian options", "Offerings"), bool("serves_halal_food", "Halal food", "Offerings"),
  bool("has_seating_outdoors", "Outdoor seating", "Amenities"), bool("is_good_for_kids", "Good for kids", "Children"), bool("has_high_chairs", "High chairs", "Children"),
  bool("accepts_reservations", "Accepts reservations", "Planning"),
];

function demoCafe(location: string) {
  return location.endsWith("/1006");
}

export class DemoProfileApi implements ProfileApi {
  async searchCategories(query: string): Promise<Category[]> {
    const q = query.toLowerCase();
    return DEMO_CATEGORIES.filter((c) => c.name.toLowerCase().includes(q)).slice(0, 20);
  }
  async categoryDetails(ids: string[]): Promise<CategoryDetails[]> {
    return ids.map((id) => ({
      id,
      name: DEMO_CATEGORIES.find((c) => c.id === id)?.name ?? id.replace("categories/gcid:", "").replace(/_/g, " "),
      serviceTypes: DEMO_SERVICES[id] ?? [],
      moreHoursTypes: DEMO_HOURS_TYPES[id] ?? [{ id: "ONLINE_SERVICE_HOURS", name: "Online service hours" }],
    }));
  }
  async attributeMeta(location: string): Promise<AttributeMeta[]> {
    return [...(demoCafe(location) ? CAFE_ATTRS : DENTAL_ATTRS), ...COMMON_ATTRS];
  }
  async getAttributes(location: string): Promise<AttributeValue[]> {
    const base: AttributeValue[] = [
      { id: "attributes/has_wheelchair_accessible_entrance", type: "BOOL", bool: true },
      { id: "attributes/pay_credit_card", type: "BOOL", bool: true },
      { id: "attributes/url_instagram", type: "URL", uris: [`https://www.instagram.com/${demoCafe(location) ? "oliveandthyme" : "bloomdental"}`] },
      { id: "attributes/languages_spoken", type: "REPEATED_ENUM", set: ["arabic", "english"] },
    ];
    return demoCafe(location) ? [...base, { id: "attributes/has_dine_in", type: "BOOL", bool: true }, { id: "attributes/has_delivery", type: "BOOL", bool: true }] : [...base, { id: "attributes/requires_appointments", type: "BOOL", bool: true }];
  }
  async updateAttributes(): Promise<void> {}
  async listMedia(_a: string, location: string): Promise<MediaItem[]> {
    const id = location.split("/")[1];
    const cats = demoCafe(location) ? ["COVER", "LOGO", "FOOD_AND_DRINK", "FOOD_AND_DRINK", "INTERIOR", "MENU"] : ["COVER", "LOGO", "EXTERIOR", "INTERIOR", "AT_WORK", "TEAMS"];
    const owner: MediaItem[] = cats.map((category, i) => ({
      name: `accounts/demo/${location}/media/o${i}`, source: "OWNER", format: "PHOTO", category,
      url: `https://picsum.photos/seed/octa-${id}-${i}/1200/800`, thumbnailUrl: `https://picsum.photos/seed/octa-${id}-${i}/300/200`,
      createTime: new Date(Date.UTC(2026, 9, 1 + i * 7)).toISOString(),
    }));
    const customer: MediaItem[] = [0, 1, 2].map((i) => ({
      name: `accounts/demo/${location}/media/c${i}`, source: "CUSTOMER", format: "PHOTO",
      url: `https://picsum.photos/seed/octa-${id}-c${i}/1200/800`, thumbnailUrl: `https://picsum.photos/seed/octa-${id}-c${i}/300/200`,
      createTime: new Date(Date.UTC(2026, 10, 2 + i * 5)).toISOString(),
    }));
    return [...owner, ...customer];
  }
  async uploadMedia(_a: string, location: string, file: { bytes: Uint8Array; contentType: string } | { url: string }, category: string, description?: string): Promise<MediaItem> {
    const n = Date.now();
    const u = "url" in file ? file.url : `https://picsum.photos/seed/octa-up-${n}/1200/800`;
    return { name: `accounts/demo/${location}/media/u${n}`, source: "OWNER", format: "PHOTO", category, url: u, thumbnailUrl: "url" in file ? file.url : `https://picsum.photos/seed/octa-up-${n}/300/200`, description, createTime: new Date().toISOString() };
  }
  async setMediaCategory(): Promise<void> {}
  async deleteMedia(): Promise<void> {}
  async getFoodMenus(_a: string, location: string): Promise<FoodMenu[]> {
    if (!demoCafe(location)) return [];
    const aed = (amount: number) => ({ currency: "AED", amount });
    return [{
      name: "All-day menu", cuisines: ["MIDDLE_EASTERN", "BREAKFAST"], sections: [
        { name: "Breakfast", items: [
          { name: "Za'atar manakish", description: "Wild thyme, sesame and olive oil on fresh dough", price: aed(22), dietary: ["VEGETARIAN", "HALAL"] },
          { name: "Shakshuka", description: "Eggs in spiced tomato and peppers, with bread", price: aed(38), dietary: ["VEGETARIAN"], spiciness: "MILD" },
        ] },
        { name: "Coffee", items: [
          { name: "Flat white", price: aed(19), dietary: ["VEGETARIAN"] },
          { name: "Spanish latte", price: aed(24), dietary: ["VEGETARIAN"] },
        ] },
      ],
    }];
  }
  async updateFoodMenus(): Promise<void> {}
  async listActionLinks(location: string): Promise<ActionLink[]> {
    return demoCafe(location) ? [{ type: "FOOD_ORDERING", uri: "https://example.com/cafe/order" }] : [];
  }
  async saveActionLinks(): Promise<void> {}
  async voiceOfMerchant(location: string): Promise<VoiceOfMerchant> {
    return location.endsWith("/1004")
      ? { hasVoiceOfMerchant: false, hasBusinessAuthority: false, next: "VERIFY" }
      : { hasVoiceOfMerchant: true, hasBusinessAuthority: true };
  }
  async verificationOptions(): Promise<VerificationOption[]> {
    return [
      { method: "SMS", detail: "+20 2 0000 0004" },
      { method: "PHONE_CALL", detail: "+20 2 0000 0004" },
      { method: "EMAIL", detail: "manager@example.com" },
      { method: "ADDRESS", detail: "Bloom Dental Clinic - New Cairo, 90th Street, Cairo" },
    ];
  }
  async listVerifications(): Promise<Verification[]> {
    return [];
  }
  async startVerification(location: string, option: VerificationOption): Promise<Verification> {
    return { name: `${location}/verifications/demo-${Date.now()}`, method: option.method, state: "PENDING", createTime: new Date().toISOString() };
  }
  async completeVerification(_name: string, pin: string): Promise<void> {
    if (!/^\d{5,6}$/.test(pin)) throw new Error("Wrong code");
  }
  async setNotifications(): Promise<void> {}
  async googleSuggestions(location: string, ours: Record<string, string>): Promise<GoogleSuggestion[]> {
    if (!location.endsWith("/1002")) return [];
    return [
      { field: "phone", ours: ours.phone ?? "", google: "+971 4 000 0099" },
      { field: "regularHours", ours: ours.regularHours ?? "", google: "SUN 10:00-22:00, MON 10:00-22:00, TUE 10:00-22:00", googleHours: (["SUNDAY", "MONDAY", "TUESDAY"] as const).map((day) => ({ day, open: "10:00", close: "22:00" })) },
    ];
  }
  async createLocation(): Promise<string> {
    return `locations/${Math.floor(2000 + Math.random() * 7000)}`;
  }
}

export function profileApiFor(opts: { demoMode: boolean; encryptedRefreshToken?: string | null }): ProfileApi {
  if (opts.demoMode || !opts.encryptedRefreshToken) return new DemoProfileApi();
  return new LiveProfileApi(new LiveGbpClient(opts.encryptedRefreshToken));
}

