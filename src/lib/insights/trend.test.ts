import { describe, expect, it } from "vitest";
import { allowedTrendBys, bucketEnd, bucketStart, pickTrendBy, shareOf, trendKey, trendKeys, trendLabel, trendReadout } from "./trend";

describe("trend groupings", () => {
  it("offers daily up to 92 days and weekly up to 731", () => {
    expect(allowedTrendBys(92)).toEqual(["day", "week", "month", "quarter"]);
    expect(allowedTrendBys(93)).toEqual(["week", "month", "quarter"]);
    expect(allowedTrendBys(732)).toEqual(["month", "quarter"]);
  });
  it("falls back to the next coarser grouping", () => {
    expect(pickTrendBy("day", 365)).toBe("week");
    expect(pickTrendBy("week", 5000)).toBe("month");
    expect(pickTrendBy("quarter", 10)).toBe("quarter");
  });
  it("picks a grouping automatically from the length", () => {
    expect(pickTrendBy("auto", 28)).toBe("day");
    expect(pickTrendBy("auto", 90)).toBe("week");
    expect(pickTrendBy("auto", 365)).toBe("month");
    expect(pickTrendBy("auto", 5000)).toBe("quarter");
  });
});

describe("trend keys", () => {
  it("keys a day by its bucket", () => {
    expect(trendKey("2026-11-05", "day")).toBe("2026-11-05");
    expect(trendKey("2026-11-05", "week")).toBe("2026-11-02"); // Monday
    expect(trendKey("2026-11-05", "month")).toBe("2026-11");
    expect(trendKey("2026-11-05", "quarter")).toBe("2026-Q4");
  });
  it("lists every bucket of a range, empty ones included", () => {
    expect(trendKeys({ from: "2026-10-30", to: "2026-11-02" }, "day")).toEqual(["2026-10-30", "2026-10-31", "2026-11-01", "2026-11-02"]);
    expect(trendKeys({ from: "2026-11-04", to: "2026-11-17" }, "week")).toEqual(["2026-11-02", "2026-11-09", "2026-11-16"]);
    expect(trendKeys({ from: "2026-06-15", to: "2026-11-01" }, "month")).toEqual(["2026-06", "2026-07", "2026-08", "2026-09", "2026-10", "2026-11"]);
    expect(trendKeys({ from: "2025-11-20", to: "2026-05-01" }, "quarter")).toEqual(["2025-Q4", "2026-Q1", "2026-Q2"]);
  });
});

describe("labels and shares", () => {
  it("formats axis labels", () => {
    expect(trendLabel("2026-11-03", "day")).toBe("Nov 3");
    expect(trendLabel("2026-11-02", "week")).toBe("Wk of Nov 2");
    expect(trendLabel("2026-11-02", "week", true)).toBe("Nov 2");
    expect(trendLabel("2026-11", "month")).toBe("Nov 2026");
    expect(trendLabel("2026-11", "month", true)).toBe("Nov");
    expect(trendLabel("2026-Q4", "quarter")).toBe("Q4 2026");
  });
  it("gives a share or null", () => {
    expect(shareOf(1, 3)).toBe(33.3);
    expect(shareOf(0, 0)).toBeNull();
  });
});

describe("bucket bounds", () => {
  it("gives the first and last day of each bucket", () => {
    expect([bucketStart("2026-11-02", "week"), bucketEnd("2026-11-02", "week")]).toEqual(["2026-11-02", "2026-11-08"]);
    expect([bucketStart("2024-02", "month"), bucketEnd("2024-02", "month")]).toEqual(["2024-02-01", "2024-02-29"]);
    expect([bucketStart("2026-Q4", "quarter"), bucketEnd("2026-Q4", "quarter")]).toEqual(["2026-10-01", "2026-12-31"]);
  });
});

describe("trendReadout", () => {
  const months = ["2026-01", "2026-02", "2026-03", "2026-04", "2026-05", "2026-06", "2026-07", "2026-08", "2026-09", "2026-10", "2026-11"];
  const t = { by: "month" as const, buckets: months, range: { from: "2026-01-01", to: "2026-11-23" }, today: "2026-11-23" };
  const waiting = {
    label: "Waiting Time",
    kind: "issue" as const,
    positive: [1, 6, 8, 3, 6, 6, 6, 8, 6, 7, 2],
    mixed: [0, 0, 1, 2, 0, 0, 3, 1, 1, 0, 1],
    negative: [14, 27, 18, 20, 26, 26, 27, 16, 23, 38, 7],
  };

  it("summarises, compares the halves of the finished months and names the running one", () => {
    const lines = trendReadout(t, waiting, "in 2026");
    expect(lines[0]).toBe("Waiting Time was mentioned 310 times in 2026: 78.1% negative, 19% positive and 2.9% mixed.");
    // Jan–May: 105 of 132 negative (79.5%); Jun–Oct: 130 of 168 (77.4%).
    expect(lines[1]).toBe("The negative share held steady: 79.5% in Jan 2026 – May 2026 and 77.4% in Jun 2026 – Oct 2026.");
    expect(lines[2]).toBe("Latest full month, Oct 2026: 38 of 45 mentions negative (84.4%), against 23 of 30 (76.7%) in Sep 2026.");
    expect(lines[3]).toBe("Most negative mentions: Oct 2026 (38).");
    expect(lines.at(-1)).toBe("Nov 2026 is still in progress, so its point is lower.");
  });

  it("calls a direction when the share moves by 5 points or more", () => {
    const better = { ...waiting, negative: [20, 20, 20, 20, 20, 5, 5, 5, 5, 5, 0], positive: [2, 2, 2, 2, 2, 15, 15, 15, 15, 15, 0], mixed: Array(11).fill(0) };
    expect(trendReadout(t, better, "in 2026")[1]).toMatch(/^The negative share fell from 90\.9% .* to 25% .*: patients are happier with Waiting Time lately\.$/);
  });

  it("reads Positive Commendations by its positive share and flags thin data and cut weeks", () => {
    const week = { by: "week" as const, buckets: ["2024-12-30", "2025-01-06"], range: { from: "2025-01-01", to: "2025-01-12" }, today: "2026-11-23" };
    const lines = trendReadout(week, { label: "Positive Commendations", kind: "commendation", positive: [3, 4], mixed: [0, 1], negative: [0, 0] }, "in 2025");
    expect(lines[0]).toBe("Positive Commendations was mentioned 8 times in 2025: 87.5% positive, 12.5% mixed and 0% negative.");
    expect(lines).toContain("Only 8 mentions in all, so a few reviews can move the percentages a lot.");
    expect(lines.at(-1)).toBe("Wk of Dec 30 only counts from Jan 1, 2025, so its point is lower.");
  });

  it("says so when there are no mentions", () => {
    expect(trendReadout(t, { ...waiting, positive: Array(11).fill(0), mixed: Array(11).fill(0), negative: Array(11).fill(0) }, "in this period")).toEqual(["No mentions of Waiting Time in this period."]);
  });
});
