import "server-only";
// Finds service areas (cities, districts, postcodes) with their Google place IDs, which the
// Business Profile API needs for serviceArea. Uses Places API (New) autocomplete when
// GOOGLE_MAPS_API_KEY is set (this needs billing on the Google Cloud project).

export interface PlaceSuggestion {
  placeId: string;
  placeName: string;
}

const DEMO_PLACES = [
  "Dubai, United Arab Emirates", "Dubai Marina, Dubai", "Downtown Dubai, Dubai", "Jumeirah, Dubai", "Sharjah, United Arab Emirates", "Abu Dhabi, United Arab Emirates",
  "Riyadh, Saudi Arabia", "Jeddah, Saudi Arabia", "Dammam, Saudi Arabia", "Cairo, Egypt", "New Cairo, Cairo", "Giza, Egypt", "Alexandria, Egypt",
  "London, UK", "Marylebone, London", "Westminster, London", "Doha, Qatar", "Kuwait City, Kuwait",
];

export function placesConfigured() {
  return Boolean(process.env.GOOGLE_MAPS_API_KEY);
}

export async function searchPlaces(query: string, opts: { demo: boolean; languageCode: string; regionCode?: string }): Promise<PlaceSuggestion[]> {
  const q = query.trim();
  if (q.length < 2) return [];
  if (opts.demo || !placesConfigured()) {
    if (!opts.demo) return [];
    return DEMO_PLACES.filter((p) => p.toLowerCase().includes(q.toLowerCase())).slice(0, 8).map((placeName) => ({ placeName, placeId: `ChIJdemo_${placeName.replace(/\W+/g, "_")}` }));
  }
  const res = await fetch("https://places.googleapis.com/v1/places:autocomplete", {
    method: "POST",
    headers: { "content-type": "application/json", "X-Goog-Api-Key": process.env.GOOGLE_MAPS_API_KEY!, "X-Goog-FieldMask": "suggestions.placePrediction.placeId,suggestions.placePrediction.text" },
    body: JSON.stringify({ input: q, includedPrimaryTypes: ["(regions)"], languageCode: opts.languageCode, ...(opts.regionCode ? { includedRegionCodes: [opts.regionCode.toLowerCase()] } : {}) }),
  });
  if (!res.ok) throw new Error(`Places API ${res.status}: ${await res.text()}`);
  const r = (await res.json()) as { suggestions?: { placePrediction?: { placeId: string; text?: { text: string } } }[] };
  return (r.suggestions ?? []).flatMap((s) => (s.placePrediction ? [{ placeId: s.placePrediction.placeId, placeName: s.placePrediction.text?.text ?? s.placePrediction.placeId }] : []));
}
