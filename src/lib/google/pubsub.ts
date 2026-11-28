import { timingSafeEqual } from "node:crypto";

/** Checks the shared secret on the Pub/Sub push URL. */
export function pushTokenOk(given: string | null, want = process.env.GOOGLE_PUBSUB_PUSH_TOKEN) {
  if (!want || !given) return false;
  const a = Buffer.from(given);
  const b = Buffer.from(want);
  return a.length === b.length && timingSafeEqual(a, b);
}

/** Pulls "locations/123" out of "accounts/1/locations/123/reviews/x". */
export function locationNameOf(path: string | undefined) {
  return path?.match(/locations\/[^/]+/)?.[0];
}

export interface GbpNotification {
  type: string;
  location?: string;
}

/** Decodes a Pub/Sub push body. Returns null when it is not a Business Profile notification. */
export function decodePush(body: unknown): GbpNotification | null {
  const data = (body as { message?: { data?: string } } | null)?.message?.data;
  if (!data) return null;
  try {
    const e = JSON.parse(Buffer.from(data, "base64").toString("utf8")) as Record<string, string>;
    const type = e.type ?? e.notificationType;
    const location = locationNameOf(e.location ?? e.review ?? e.mediaItem ?? e.name);
    return type ? { type, location } : null;
  } catch {
    return null;
  }
}
