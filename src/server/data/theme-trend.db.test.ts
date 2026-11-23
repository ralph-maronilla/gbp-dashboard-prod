import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { ID, owner, seed } from "../../../tests/db/helpers";
import { withRls } from "../db/with-rls";
import { getThemeInsights, getThemeTrend } from "./insights";

vi.mock("../db/prisma", () => ({ getPrisma: () => owner }));

const TZ = "Asia/Manila";
const NOW = new Date("2026-11-20T04:00:00Z");

beforeAll(async () => {
  await seed();
  // Written reviews across three months; 23:30 Manila on Sep 30 still counts in September.
  await owner.$executeRawUnsafe(`
    insert into public.reviews (location_id, gbp_review_id, rating, create_time, comment) values
      ('${ID.loc1}', 'trend-1', 1, '2026-09-30T15:30:00Z', 'We waited 3 hours, very slow queue'),
      ('${ID.loc1}', 'trend-2', 5, '2026-10-05T02:00:00Z', 'No waiting at all, fast and kind doctor'),
      ('${ID.loc1}', 'trend-3', 2, '2026-10-20T02:00:00Z', 'Long wait but the doctor was kind'),
      ('${ID.loc2}', 'trend-4', 5, '2026-11-02T02:00:00Z', 'Salamat po, mabait ang staff')`);
});
afterAll(() => owner.$disconnect());

describe("Review Theme Trends", () => {
  it("adds up to the tile mentions and buckets by Manila month", async () => {
    const query = { range: "last3m" as const, by: "month" as const };
    const [trend, tiles] = await withRls(ID.admin, async (tx) => [
      await getThemeTrend(tx, null, query, TZ, NOW),
      await getThemeInsights(tx, null, { ...query, granularity: "auto", group_by: "area" }, TZ),
    ] as const);
    expect(trend.by).toBe("month");
    expect(trend.buckets).toEqual(["2026-09", "2026-10", "2026-11"]);
    for (const t of trend.themes) {
      const sum = [...t.positive, ...t.mixed, ...t.negative].reduce((a, b) => a + b, 0);
      expect(sum, t.key).toBe(tiles.themes.find((x) => x.key === t.key)!.mentions);
    }
    const waiting = trend.themes.find((t) => t.key === "waiting")!;
    expect(waiting.negative[0]).toBe(1); // the Sep 30, 23:30 Manila review
    expect(trend.years).toEqual([2026]);
  });

  it("offers only the groupings that fit the period and falls back to a coarser one", async () => {
    const trend = await withRls(ID.admin, (tx) => getThemeTrend(tx, null, { from: "2023-01-01", to: "2026-11-19", by: "day" }, TZ, NOW));
    expect(trend.allowed).toEqual(["month", "quarter"]);
    expect(trend.by).toBe("month");
    expect(trend.buckets[0]).toBe("2023-01");
    const year = await withRls(ID.admin, (tx) => getThemeTrend(tx, null, { range: "last12m", by: "day" }, TZ, NOW));
    expect(year.allowed).toEqual(["week", "month", "quarter"]);
    expect(year.by).toBe("week");
  });

  it("shows one calendar year and lists the years that have reviews", async () => {
    await owner.$executeRawUnsafe(`insert into public.reviews (location_id, gbp_review_id, rating, create_time, comment) values
      ('${ID.loc1}', 'trend-old', 1, '2024-12-31T16:30:00Z', 'We waited 3 hours, very slow queue')`); // 00:30 on Jan 1, 2025 in Manila
    const y2025 = await withRls(ID.admin, (tx) => getThemeTrend(tx, null, { from: "2025-01-01", to: "2025-12-31", by: "auto" }, TZ, NOW));
    expect(y2025.by).toBe("month");
    expect(y2025.buckets).toHaveLength(12);
    expect(y2025.themes.find((t) => t.key === "waiting")!.negative[0]).toBe(1);
    expect(y2025.years).toEqual([2026, 2025]);
    await owner.$executeRawUnsafe(`delete from public.reviews where gbp_review_id = 'trend-old'`);
  });

  it("only counts the caller's locations", async () => {
    const trend = await withRls(ID.manager, (tx) => getThemeTrend(tx, [ID.loc1], { range: "last3m", by: "month" }, TZ, NOW));
    const staff = trend.themes.find((t) => t.key === "staff")!;
    expect([...staff.positive, ...staff.mixed, ...staff.negative].reduce((a, b) => a + b, 0)).toBe(0); // loc2's review is hidden
  });
});
