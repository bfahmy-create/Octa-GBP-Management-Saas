import { describe, expect, it } from "vitest";
import { geoFromHeaders, hourIn, newSlug, parseUserAgent, withUtm } from "./links";
import { demoDailyMetrics, hoursFromGoogle, hoursToGoogle, specialFromGoogle, specialToGoogle } from "./google/client";

const base = { destinationKind: "website", source: "instagram", campaign: null, addUtm: true };

describe("tracked links", () => {
  it("adds UTM tags per source and branch", () => {
    const u = new URL(withUtm({ ...base, destinationUrl: "https://clinic.com/offer?x=1" }, "Bloom Dental - Marina"));
    expect(u.searchParams.get("utm_source")).toBe("instagram");
    expect(u.searchParams.get("utm_medium")).toBe("social");
    expect(u.searchParams.get("utm_campaign")).toBe("octaplaces");
    expect(u.searchParams.get("utm_content")).toBe("bloom_dental_marina");
    expect(u.searchParams.get("x")).toBe("1");
  });
  it("uses the GBP convention for the Google profile and keeps existing tags", () => {
    const u = new URL(withUtm({ ...base, source: "google_profile", destinationUrl: "https://clinic.com/?utm_source=mine" }));
    expect(u.searchParams.get("utm_source")).toBe("mine");
    expect(u.searchParams.get("utm_campaign")).toBe("gbp_listing");
  });
  it("never tags Google review or maps links", () => {
    const url = "https://search.google.com/local/writereview?placeid=abc";
    expect(withUtm({ ...base, destinationKind: "review", destinationUrl: url })).toBe(url);
  });
  it("reads devices and flags bots", () => {
    expect(parseUserAgent("Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit Mobile Safari").device).toBe("mobile");
    expect(parseUserAgent("Mozilla/5.0 (iPad; CPU OS 17_0 like Mac OS X)").device).toBe("tablet");
    expect(parseUserAgent("Mozilla/5.0 (Windows NT 10.0) Chrome/120").device).toBe("desktop");
    expect(parseUserAgent("WhatsApp/2.23 A").isBot).toBe(true);
    expect(parseUserAgent("facebookexternalhit/1.1").isBot).toBe(true);
  });
  it("decodes geo headers and hours in the branch time zone", () => {
    const g = geoFromHeaders(new Headers({ "x-vercel-ip-country": "AE", "x-vercel-ip-city": "Abu%20Dhabi" }));
    expect(g).toEqual({ country: "AE", region: null, city: "Abu Dhabi" });
    expect(hourIn(new Date("2026-11-28T06:30:00Z"), "Asia/Dubai")).toBe(10);
    expect(newSlug()).toMatch(/^[a-zA-Z2-9]{7}$/);
  });
});

describe("google profile shapes", () => {
  it("round-trips weekly hours, including overnight", () => {
    const hours = [{ day: "FRIDAY" as const, open: "18:00", close: "02:00" }, { day: "MONDAY" as const, open: "09:00", close: "17:30" }];
    const g = hoursToGoogle(hours);
    expect(g.periods[0]).toMatchObject({ openDay: "FRIDAY", closeDay: "SATURDAY", closeTime: { hours: 2, minutes: 0 } });
    expect(hoursFromGoogle(g)).toEqual(hours);
  });
  it("round-trips holiday hours", () => {
    const s = [{ date: "2026-12-25", closed: true }, { date: "2027-03-20", closed: false, open: "10:00", close: "14:00" }];
    expect(specialFromGoogle(specialToGoogle(s))).toEqual(s);
  });
  it("generates stable demo metrics for every day", () => {
    const a = demoDailyMetrics("locations/1001", "2026-11-01", "2026-11-03");
    expect(a).toEqual(demoDailyMetrics("locations/1001", "2026-11-01", "2026-11-03"));
    expect(new Set(a.map((v) => v.date)).size).toBe(3);
  });
});
