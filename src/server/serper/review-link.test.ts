import { describe, expect, it } from "vitest";
import { buildReviewUrl, safeUrl } from "./review-link";

// A real review and its link as Serper returned them (2026-11), minus the ?hl= suffix.
const ID = "Ci9DQUlRQUNvZENodHljRjlvT2xwaVoxSlFTa2xNWlRjNGVESkRkVEUxWTFwMmFuYxAB";
const CID = BigInt("0x8eaddfcd1b32ca52").toString();
const LINK =
  "https://www.google.com/maps/reviews/data=!4m8!14m7!1m6!2m5!1sCi9DQUlRQUNvZENodHljRjlvT2xwaVoxSlFTa2xNWlRjNGVESkRkVEUxWTFwMmFuYxAB!2m1!1s0x0:0x8eaddfcd1b32ca52!3m1!1s2@1:CAIQACodChtycF9oOlpiZ1JQSklMZTc4eDJDdTE1Y1p2anc%7C%7C";

describe("buildReviewUrl", () => {
  it("rebuilds Serper's link from the stored review id and place CID", () => {
    expect(buildReviewUrl(`serper:${ID}`, `serper:${CID}`)).toBe(LINK);
  });
  it("gives null for ids and locations it cannot build a link for", () => {
    expect(buildReviewUrl("serper:0123456789abcdef0123456789abcdef01234567", `serper:${CID}`)).toBeNull(); // fallback hash
    expect(buildReviewUrl(`serper:${ID}`, "serper:pid:ChIJN1t_tDeuEmsRUsoyG83frY4")).toBeNull(); // place-id location
    expect(buildReviewUrl(ID, `serper:${CID}`)).toBeNull();
    expect(buildReviewUrl("serper:", `serper:${CID}`)).toBeNull();
    expect(buildReviewUrl("serper:stub-r1-1", `serper:${CID}`)).toBeNull();
  });
});

describe("safeUrl", () => {
  it("keeps http(s) links and drops anything else", () => {
    expect(safeUrl(` ${LINK}?hl=en-US `)).toBe(`${LINK}?hl=en-US`);
    expect(safeUrl("javascript:alert(1)")).toBeNull();
    expect(safeUrl("https://a b")).toBeNull();
    expect(safeUrl(undefined)).toBeNull();
  });
});
