// Shapes OctaPlaces uses for the full Google Business Profile. They mirror Google's
// Business Information, Place Actions, Verifications, Notifications and v4 Media/FoodMenus
// resources, simplified for forms. Converters live next to the API calls.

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

/** A Google category. id is Google's resource name, e.g. "categories/gcid:dentist". */
export interface Category {
  id: string;
  name: string;
}
export interface CategoryDetails extends Category {
  serviceTypes: { id: string; name: string }[];
  moreHoursTypes: { id: string; name: string }[];
}

export interface PostalAddress {
  regionCode: string; // ISO country, "AE"
  postalCode?: string;
  administrativeArea?: string;
  locality?: string;
  sublocality?: string;
  addressLines: string[];
}

export type ServiceBusinessType = "CUSTOMER_LOCATION_ONLY" | "CUSTOMER_AND_BUSINESS_LOCATION";
export interface ServiceArea {
  businessType: ServiceBusinessType;
  places: { placeName: string; placeId: string }[];
}

/** Extra hours such as delivery, takeout, drive-through or senior hours. typeId comes from the category. */
export interface MoreHours {
  typeId: string;
  periods: HoursPeriod[];
}

export interface Price {
  currency: string;
  amount: number;
}

/** A service: either a Google-defined service type of the category, or a custom one. */
export interface ServiceItem {
  serviceTypeId?: string; // structured: "job_type_id:dental_cleaning"
  categoryId?: string; // free-form: which of the branch's categories it belongs to
  name: string;
  description?: string;
  price?: Price;
}

export type AttributeType = "BOOL" | "ENUM" | "URL" | "REPEATED_ENUM";
export interface AttributeMeta {
  id: string; // "attributes/has_wheelchair_accessible_entrance"
  name: string;
  group: string;
  type: AttributeType;
  repeatable: boolean;
  options: { value: string; name: string }[];
}
export interface AttributeValue {
  id: string;
  type: AttributeType;
  bool?: boolean;
  enumValue?: string;
  set?: string[]; // REPEATED_ENUM
  uris?: string[]; // URL
}

export interface MediaItem {
  name: string;
  source: "OWNER" | "CUSTOMER";
  format: "PHOTO" | "VIDEO";
  category?: string;
  url: string;
  thumbnailUrl?: string;
  description?: string;
  createTime?: string;
}
export const MEDIA_CATEGORIES = ["COVER", "PROFILE", "LOGO", "EXTERIOR", "INTERIOR", "PRODUCT", "AT_WORK", "FOOD_AND_DRINK", "MENU", "COMMON_AREA", "ROOMS", "TEAMS", "ADDITIONAL"] as const;

export interface FoodMenuItem {
  name: string;
  description?: string;
  price?: Price;
  dietary: string[]; // VEGETARIAN, VEGAN, HALAL, ...
  spiciness?: string; // MILD, MEDIUM, HOT
}
export interface FoodMenuSection {
  name: string;
  description?: string;
  items: FoodMenuItem[];
}
export interface FoodMenu {
  name: string;
  description?: string;
  sourceUrl?: string;
  cuisines: string[];
  sections: FoodMenuSection[];
}
export const DIETARY = ["HALAL", "KOSHER", "ORGANIC", "VEGAN", "VEGETARIAN"] as const;

export const ACTION_LINK_TYPES = ["APPOINTMENT", "ONLINE_APPOINTMENT", "DINING_RESERVATION", "FOOD_ORDERING", "FOOD_DELIVERY", "FOOD_TAKEOUT", "SHOP_ONLINE"] as const;
export type ActionLinkType = (typeof ACTION_LINK_TYPES)[number];
export interface ActionLink {
  type: ActionLinkType;
  uri: string;
}

/** Everything editable on the location itself (Business Information locations.patch). */
export interface ProfileDetails {
  title: string;
  storeCode?: string;
  labels: string[];
  primaryCategory?: Category;
  additionalCategories: Category[];
  address?: PostalAddress;
  serviceArea?: ServiceArea;
  openingDate?: string; // "2015-06" or "2015-06-12"
  phone?: string;
  additionalPhones: string[];
  websiteUrl?: string;
  description?: string;
  moreHours: MoreHours[];
  serviceItems: ServiceItem[];
  canHaveFoodMenus: boolean;
}

export interface VoiceOfMerchant {
  hasVoiceOfMerchant: boolean;
  hasBusinessAuthority: boolean;
  /** What Google says to do next, if anything. */
  next?: "VERIFY" | "PENDING_VERIFICATION" | "WAIT" | "RESOLVE_OWNERSHIP_CONFLICT" | "COMPLY_WITH_GUIDELINES";
  reason?: string;
}
export type VerificationMethod = "ADDRESS" | "EMAIL" | "PHONE_CALL" | "SMS" | "AUTO" | "VETTED_PARTNER";
export interface VerificationOption {
  method: VerificationMethod;
  detail?: string; // phone number, email, address
}
export interface Verification {
  name: string;
  method: string;
  state: string; // PENDING | COMPLETED | FAILED
  createTime: string;
}

export const NOTIFICATION_TYPES = ["NEW_REVIEW", "UPDATED_REVIEW", "GOOGLE_UPDATE", "NEW_CUSTOMER_MEDIA", "DUPLICATE_LOCATION", "VOICE_OF_MERCHANT_UPDATED"] as const;

/** Fields where Google holds a different value than the owner (getGoogleUpdated diffMask). */
export interface GoogleSuggestion {
  field: string; // our field name: title, phone, websiteUrl, description, address, primaryCategory, regularHours
  ours: string;
  google: string;
  googleHours?: HoursPeriod[];
}

export interface NewLocationInput {
  title: string;
  primaryCategory: Category;
  additionalCategories?: Category[];
  address?: PostalAddress;
  phone?: string;
  websiteUrl?: string;
  languageCode: string;
}
