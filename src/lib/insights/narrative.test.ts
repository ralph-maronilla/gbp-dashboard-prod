import { describe, expect, it } from "vitest";
import { managementInsight } from "./narrative";
import { commendationSignal, themeSignal } from "./signals";
import type { ThemeStat } from "@/lib/schemas/insights";
import type { ThemeKey } from "./themes";

const issue = (key: string, label: string, mentions: number, negative: number): ThemeStat => ({
  key: key as ThemeKey,
  label,
  kind: "issue",
  mentions,
  positive_pct: mentions ? 100 - negative : null,
  mixed_pct: mentions ? 0 : null,
  negative_pct: mentions ? negative : null,
  signal: themeSignal(mentions ? negative : null),
});
const praise = (mentions: number, positive: number): ThemeStat => ({
  key: "commendation" as ThemeKey,
  label: "Positive Commendations",
  kind: "commendation",
  mentions,
  positive_pct: positive,
  mixed_pct: 0,
  negative_pct: 100 - positive,
  signal: commendationSignal(positive),
});

describe("managementInsight", () => {
  const themes = [
    issue("waiting", "Waiting Time", 1203, 41.2),
    issue("billing", "Billing", 310, 18),
    issue("doctors", "Doctors/Care", 900, 6),
    issue("staff", "Staff/Service", 15, 4),
    issue("facilities", "Facilities", 50, 30),
    issue("appointments", "Appointments/Contact", 0, 0),
    issue("diagnostics", "Diagnostics/Pharmacy", 8, 60),
    praise(2140, 86),
  ];

  it("summarises the themes worst first (thin ones last), with figures and the worst location", () => {
    const lines = managementInsight(themes, 8374, { waiting: { id: "l1", name: "Makati", mentions: 48, negative: 30 } });
    expect(lines).toEqual([
      "Of the 7 issue themes, 3 need attention and 1 needs monitoring (based on 8,374 reviews with text).",
      "Waiting Time needs attention: 41% of 1,203 mentions are negative, worst at Makati (63% of 48).",
      "Facilities needs attention: 30% of 50 mentions are negative.",
      "Also needs attention: Diagnostics/Pharmacy (60% of 8 mentions).",
      "Billing (18% of 310 mentions) needs monitoring.",
      "Few complaints about Doctors/Care (under 10% negative).",
      "Positive Commendations is Strong Positive: 86% of 2,140 mentions are praise.",
      "Staff/Service (15) has too few mentions to judge.",
    ]);
  });

  it("names the most talked-about issue when it is not already named, and never calls Low Concern a strength", () => {
    const lines = managementInsight([issue("waiting", "Waiting Time", 40, 30), issue("doctors", "Doctors/Care", 900, 6)], 1000);
    expect(lines).toContain("Doctors/Care is the most talked-about issue (900 mentions, 6% negative).");
    expect(lines.join(" ")).not.toMatch(/strength/i);
  });

  it("says when nothing is flagged", () => {
    expect(managementInsight([issue("doctors", "Doctors/Care", 100, 5)], 120)[0]).toBe(
      "No issue theme needs attention or monitoring (based on 120 reviews with text).",
    );
  });

  it("flags thin Positive Commendations", () => {
    expect(managementInsight([issue("doctors", "Doctors/Care", 100, 5), praise(6, 100)], 120)).toContain(
      "Positive Commendations is Strong Positive: 100% of 6 mentions are praise (few mentions, so read with care).",
    );
  });

  it("handles a period without review text", () => {
    expect(managementInsight([issue("doctors", "Doctors/Care", 0, 0)], 0)).toEqual(["Not enough review text in this period to identify themes."]);
  });
});
