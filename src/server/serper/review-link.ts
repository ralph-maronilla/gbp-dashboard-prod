/**
 * Direct links to one Google review. Serper sends the link with each review (stored as reviews.review_url since
 * 2026-11); reviews saved before that are given the same link rebuilt from their stored review id and place CID.
 *
 * Serper's link (verified live 2026-11, 20 of 20 rebuilt exactly):
 *   https://www.google.com/maps/reviews/data=!4m8!14m7!1m6!2m5!1s<id>!2m1!1s0x0:<cid hex>!3m1!1s2@1:<inner>%7C%7C
 * where <id> is Google's review id (base64url) and <inner> is the token inside it: <id> decodes to
 * 0x0a <length> <inner> 0x10 0x01.
 */

const SERPER_PREFIX = "serper:";

/** Only plain http(s) links are kept: they are rendered as links and written to the CSV and the sheet. */
export function safeUrl(link: string | undefined | null): string | null {
  const v = link?.trim();
  return v && /^https?:\/\/\S+$/i.test(v) ? v : null;
}

/**
 * The review's Google Maps link, rebuilt from `reviews.gbp_review_id` ("serper:<id>") and the location's
 * `gbp_location_id` ("serper:<cid>"). Null when either is not in that form (a fallback hash id, a place-id location).
 */
export function buildReviewUrl(gbpReviewId: string, gbpLocationId: string): string | null {
  if (!gbpReviewId.startsWith(SERPER_PREFIX) || !gbpLocationId.startsWith(SERPER_PREFIX)) return null;
  const id = gbpReviewId.slice(SERPER_PREFIX.length);
  const cid = gbpLocationId.slice(SERPER_PREFIX.length);
  if (!/^\d{1,20}$/.test(cid) || !/^[A-Za-z0-9_-]+={0,2}$/.test(id)) return null;
  const raw = Buffer.from(id, "base64url");
  const len = raw[1];
  // 0x0a = field 1 (bytes); a length under 128 is one byte. Anything else is not the shape we know.
  if (raw[0] !== 0x0a || len === undefined || len >= 0x80 || raw.length < 2 + len) return null;
  const inner = raw.subarray(2, 2 + len).toString("latin1");
  if (!/^[A-Za-z0-9_-]+$/.test(inner)) return null;
  return `https://www.google.com/maps/reviews/data=!4m8!14m7!1m6!2m5!1s${id}!2m1!1s0x0:0x${BigInt(cid).toString(16)}!3m1!1s2@1:${inner}%7C%7C`;
}
