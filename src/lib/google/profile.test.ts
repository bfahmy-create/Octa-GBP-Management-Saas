import { describe, expect, it } from "vitest";
import { patchToGoogle, detailsFromGoogle, serviceItemsToGoogle, moneyToGoogle, moneyFromGoogle } from "./client";
import { attributeFromGoogle, attributeToGoogle, foodMenusFromGoogle, foodMenusToGoogle } from "./profile-api";
import { decodePush, locationNameOf, pushTokenOk } from "./pubsub";

describe("patchToGoogle", () => {
  it("only masks the fields that changed", () => {
    const { body, mask } = patchToGoogle({ title: "Bloom", websiteUrl: "https://x.com" });
    expect(mask).toEqual(["title", "websiteUri"]);
    expect(body).toEqual({ title: "Bloom", websiteUri: "https://x.com" });
  });
  it("writes categories, service area and opening date in Google's shape", () => {
    const { body, mask } = patchToGoogle({
      categories: { primary: { id: "categories/gcid:dentist", name: "Dentist" }, additional: [{ id: "categories/gcid:orthodontist", name: "Orthodontist" }] },
      serviceArea: { businessType: "CUSTOMER_LOCATION_ONLY", places: [{ placeName: "Dubai", placeId: "abc" }] },
      address: null,
      openingDate: "2015-03",
      openStatus: "OPEN",
    });
    expect(mask).toEqual(["categories", "storefrontAddress", "serviceArea", "openInfo.status", "openInfo.openingDate"]);
    expect(body.categories.additionalCategories).toEqual([{ name: "categories/gcid:orthodontist" }]);
    expect(body.serviceArea.places.placeInfos[0].placeId).toBe("abc");
    expect(body.storefrontAddress).toBeUndefined(); // cleared via the mask
    expect(body.openInfo).toEqual({ status: "OPEN", openingDate: { year: 2015, month: 3 } });
  });
  it("sends extra phones without touching the primary one", () => {
    const { mask, body } = patchToGoogle({ additionalPhones: ["+971 4 1"] });
    expect(mask).toEqual(["phoneNumbers.additionalPhones"]);
    expect(body.phoneNumbers.additionalPhones).toEqual(["+971 4 1"]);
  });
  it("writes more hours with their type", () => {
    const { body } = patchToGoogle({ moreHours: [{ typeId: "DELIVERY", periods: [{ day: "MONDAY", open: "10:00", close: "02:00" }] }] });
    expect(body.moreHours[0].hoursTypeId).toBe("DELIVERY");
    expect(body.moreHours[0].periods[0].closeDay).toBe("TUESDAY"); // overnight
  });
});

describe("services and money", () => {
  it("round-trips prices", () => {
    expect(moneyToGoogle({ currency: "AED", amount: 12.5 })).toEqual({ currencyCode: "AED", units: "12", nanos: 500000000 });
    expect(moneyFromGoogle({ currencyCode: "AED", units: "12", nanos: 500000000 })).toEqual({ currency: "AED", amount: 12.5 });
  });
  it("writes structured and free-form services", () => {
    const out = serviceItemsToGoogle([
      { serviceTypeId: "job_type_id:cleaning", name: "Cleaning", price: { currency: "GBP", amount: 95 } },
      { categoryId: "categories/gcid:dentist", name: "Night clinic", description: "After 9pm" },
    ], "en");
    expect(out[0]).toEqual({ structuredServiceItem: { serviceTypeId: "job_type_id:cleaning" }, price: { currencyCode: "GBP", units: "95", nanos: 0 } });
    expect((out[1] as { freeFormServiceItem: unknown }).freeFormServiceItem).toEqual({ category: "categories/gcid:dentist", label: { displayName: "Night clinic", description: "After 9pm", languageCode: "en" } });
  });
  it("reads a service-area business without an address", () => {
    const d = detailsFromGoogle({ title: "Plumber", serviceArea: { businessType: "CUSTOMER_LOCATION_ONLY", places: { placeInfos: [{ placeName: "Riyadh", placeId: "p1" }] } } });
    expect(d.address).toBeUndefined();
    expect(d.serviceArea?.places).toEqual([{ placeName: "Riyadh", placeId: "p1" }]);
  });
});

describe("attributes", () => {
  it("reads every value type", () => {
    expect(attributeFromGoogle({ name: "locations/1/attributes/has_wifi", valueType: "BOOL", values: [true] })).toEqual({ id: "attributes/has_wifi", type: "BOOL", bool: true });
    expect(attributeFromGoogle({ name: "attributes/url_instagram", valueType: "URL", uriValues: [{ uri: "https://instagram.com/x" }] }).uris).toEqual(["https://instagram.com/x"]);
    expect(attributeFromGoogle({ name: "attributes/langs", valueType: "REPEATED_ENUM", repeatedEnumValue: { setValues: ["ar"] } }).set).toEqual(["ar"]);
  });
  it("writes repeated enums with explicit unset values", () => {
    expect(attributeToGoogle({ id: "attributes/langs", type: "REPEATED_ENUM", set: ["ar"] }, ["ar", "en"])).toEqual({
      name: "attributes/langs", valueType: "REPEATED_ENUM", repeatedEnumValue: { setValues: ["ar"], unsetValues: ["en"] },
    });
  });
});

describe("food menus", () => {
  it("round-trips a menu", () => {
    const menus = [{ name: "All day", cuisines: [], sections: [{ name: "Coffee", items: [{ name: "Flat white", price: { currency: "AED", amount: 19 }, dietary: ["VEGETARIAN"], spiciness: undefined }] }] }];
    const back = foodMenusFromGoogle(foodMenusToGoogle(menus, "en"));
    expect(back[0].sections[0].items[0]).toMatchObject({ name: "Flat white", price: { currency: "AED", amount: 19 }, dietary: ["VEGETARIAN"] });
  });
});

describe("pub/sub push", () => {
  it("decodes a Google notification", () => {
    const data = Buffer.from(JSON.stringify({ type: "NEW_REVIEW", review: "accounts/1/locations/42/reviews/abc" })).toString("base64");
    expect(decodePush({ message: { data } })).toEqual({ type: "NEW_REVIEW", location: "locations/42" });
    expect(decodePush({})).toBeNull();
    expect(locationNameOf("accounts/1/locations/7")).toBe("locations/7");
  });
  it("checks the push token", () => {
    expect(pushTokenOk("s3cret", "s3cret")).toBe(true);
    expect(pushTokenOk("nope", "s3cret")).toBe(false);
    expect(pushTokenOk(null, "s3cret")).toBe(false);
    expect(pushTokenOk("x", undefined)).toBe(false);
  });
});
