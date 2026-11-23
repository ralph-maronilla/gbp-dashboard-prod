/**
 * Time buckets for the Review Intelligence "Review Theme Trends" chart. Pure (shared by the server and the chart).
 * Bucket keys: day "2026-11-03", week "2026-11-02" (its Monday), month "2026-11", quarter "2026-Q4".
 */
import { addDays, addMonths, rangeDays, rangeLabel, weekStart, type DayRange } from "./date-ranges";
import { CHANGE } from "./signals";

export const TREND_BYS = ["day", "week", "month", "quarter"] as const;
export type TrendBy = (typeof TREND_BYS)[number];
export const TREND_BY_LABELS: Record<TrendBy, string> = { day: "Daily", week: "Weekly", month: "Monthly", quarter: "Quarterly" };

/** Longest period (days) each grouping is offered for, so the chart stays readable. */
export const TREND_MAX_DAYS: Record<TrendBy, number> = { day: 92, week: 731, month: Infinity, quarter: Infinity };

/** Groupings offered for a period of `days` days. */
export const allowedTrendBys = (days: number): TrendBy[] => TREND_BYS.filter((b) => days <= TREND_MAX_DAYS[b]);

/**
 * The grouping to draw: the requested one when it is offered, else the next coarser one; `auto` picks daily up to 31
 * days, weekly up to 92, monthly up to 731 (about 24 months), quarterly beyond.
 */
export function pickTrendBy(requested: TrendBy | "auto", days: number): TrendBy {
  if (requested === "auto") return days <= 31 ? "day" : days <= 92 ? "week" : days <= 731 ? "month" : "quarter";
  const allowed = allowedTrendBys(days);
  return TREND_BYS.slice(TREND_BYS.indexOf(requested)).find((b) => allowed.includes(b)) ?? "quarter";
}

/** The bucket key of a day ("YYYY-MM-DD"). */
export function trendKey(day: string, by: TrendBy): string {
  if (by === "day") return day;
  if (by === "week") return weekStart(day);
  if (by === "month") return day.slice(0, 7);
  return `${day.slice(0, 4)}-Q${Math.ceil(Number(day.slice(5, 7)) / 3)}`;
}

/** Every bucket key from `range.from` to `range.to`, oldest first, so empty buckets still get a point. */
export function trendKeys(range: DayRange, by: TrendBy): string[] {
  const out: string[] = [];
  const step = (d: string) => (by === "day" ? addDays(d, 1) : by === "week" ? addDays(d, 7) : addMonths(d, by === "month" ? 1 : 3));
  let d = by === "day" ? range.from : by === "week" ? weekStart(range.from) : by === "month" ? `${range.from.slice(0, 7)}-01` : quarterStart(range.from);
  for (; d <= range.to; d = step(d)) out.push(trendKey(d, by));
  return out;
}

const quarterStart = (day: string) => `${day.slice(0, 4)}-${String((Math.ceil(Number(day.slice(5, 7)) / 3) - 1) * 3 + 1).padStart(2, "0")}-01`;

/** Period length in days (both ends included). */
export const trendDays = (range: DayRange) => rangeDays(range);

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** Label: "Nov 3", "Wk of Nov 3" ("Nov 3" when `short`), "Nov 2026" ("Nov" when `short`), "Q4 2026". */
export function trendLabel(key: string, by: TrendBy, short = false): string {
  const month = MONTHS[Number(key.slice(5, 7)) - 1];
  if (by === "day") return `${month} ${Number(key.slice(8, 10))}`;
  if (by === "week") return `${short ? "" : "Wk of "}${month} ${Number(key.slice(8, 10))}`;
  if (by === "month") return short ? month! : `${month} ${key.slice(0, 4)}`;
  return `${key.slice(5)} ${key.slice(0, 4)}`;
}

/** Share (0-100, one decimal) of `n` in `total`; null when there is nothing to share. */
export const shareOf = (n: number, total: number): number | null => (total > 0 ? Math.round((n / total) * 1000) / 10 : null);

/** First day of a bucket ("YYYY-MM-DD"). */
export function bucketStart(key: string, by: TrendBy): string {
  if (by === "day" || by === "week") return key;
  if (by === "month") return `${key}-01`;
  return `${key.slice(0, 4)}-${String((Number(key.slice(6)) - 1) * 3 + 1).padStart(2, "0")}-01`;
}

/** Last day of a bucket. */
export function bucketEnd(key: string, by: TrendBy): string {
  const start = bucketStart(key, by);
  if (by === "day") return start;
  if (by === "week") return addDays(start, 6);
  return addDays(addMonths(start, by === "month" ? 1 : 3), -1);
}

const UNIT: Record<TrendBy, string> = { day: "day", week: "week", month: "month", quarter: "quarter" };

/** A bucket in a sentence: "Oct 3, 2026", "the week of Dec 30, 2024", "Oct 2026", "Q4 2026". */
function bucketName(key: string, by: TrendBy): string {
  if (by === "day") return rangeLabel({ from: key, to: key });
  if (by === "week") return `the week of ${rangeLabel({ from: key, to: key })}`;
  return trendLabel(key, by);
}

export interface TrendReadoutInput {
  by: TrendBy;
  buckets: string[];
  range: DayRange;
  today: string;
}
export interface TrendReadoutSeries {
  label: string;
  kind: "issue" | "commendation";
  positive: number[];
  mixed: number[];
  negative: number[];
}

const sum = (a: number[]) => a.reduce((x, y) => x + y, 0);
const pctText = (n: number, total: number) => `${shareOf(n, total) ?? 0}%`;

/**
 * "What the trend shows": plain sentences about one theme's line chart, written from its figures. Issue themes are read
 * by their negative mentions, Positive Commendations by its positive ones. A direction is only called between the two
 * halves of the finished periods when each half has CHANGE.MIN_THEME_MENTIONS mentions and the share moved by
 * CHANGE.THEME_POINTS points or more (the Reputation highlights' rules). Periods cut by the range or still running are
 * named, because their points are lower.
 */
export function trendReadout(t: TrendReadoutInput, s: TrendReadoutSeries, periodName: string): string[] {
  const n = t.buckets.length;
  const totals = t.buckets.map((_, i) => s.positive[i]! + s.mixed[i]! + s.negative[i]!);
  const total = sum(totals);
  if (total === 0) return [`No mentions of ${s.label} ${periodName}.`];

  const issue = s.kind === "issue";
  const focus = issue ? s.negative : s.positive;
  const word = issue ? "negative" : "positive";
  const [pos, mix, neg] = [sum(s.positive), sum(s.mixed), sum(s.negative)];
  const out: string[] = [];
  out.push(
    issue
      ? `${s.label} was mentioned ${total.toLocaleString()} time${total === 1 ? "" : "s"} ${periodName}: ${pctText(neg, total)} negative, ${pctText(pos, total)} positive and ${pctText(mix, total)} mixed.`
      : `${s.label} was mentioned ${total.toLocaleString()} time${total === 1 ? "" : "s"} ${periodName}: ${pctText(pos, total)} positive, ${pctText(mix, total)} mixed and ${pctText(neg, total)} negative.`,
  );

  // Finished periods: wholly inside the range and over before today.
  const finished = t.buckets.map((b, i) => ({ b, i })).filter(({ b }) => bucketStart(b, t.by) >= t.range.from && bucketEnd(b, t.by) <= t.range.to && bucketEnd(b, t.by) < t.today);

  // Direction: first half of the finished periods against the second half.
  if (finished.length >= 2) {
    const half = Math.floor(finished.length / 2);
    const [a, b] = [finished.slice(0, half), finished.slice(half)];
    const share = (part: typeof a) => ({ f: sum(part.map((x) => focus[x.i]!)), t: sum(part.map((x) => totals[x.i]!)) });
    const [sa, sb] = [share(a), share(b)];
    const span = (part: typeof a) => (part.length === 1 ? trendLabel(part[0]!.b, t.by) : `${trendLabel(part[0]!.b, t.by)} – ${trendLabel(part.at(-1)!.b, t.by)}`);
    if (sa.t >= CHANGE.MIN_THEME_MENTIONS && sb.t >= CHANGE.MIN_THEME_MENTIONS) {
      const [pa, pb] = [shareOf(sa.f, sa.t)!, shareOf(sb.f, sb.t)!];
      const diff = Math.round((pb - pa) * 10) / 10;
      if (Math.abs(diff) >= CHANGE.THEME_POINTS) {
        const better = issue ? diff < 0 : diff > 0;
        out.push(`The ${word} share ${diff > 0 ? "rose" : "fell"} from ${pa}% (${span(a)}) to ${pb}% (${span(b)}): ${better ? "patients are happier" : "patients are less happy"} with ${s.label} lately.`);
      } else {
        out.push(`The ${word} share held steady: ${pa}% in ${span(a)} and ${pb}% in ${span(b)}.`);
      }
    } else {
      out.push(`Too few mentions per period to call a direction.`);
    }
  }

  // Latest finished period, against the one before.
  const done = finished.filter((x) => totals[x.i]! > 0);
  const last = done.at(-1);
  if (last) {
    const prev = done.at(-2);
    const lastText = `${focus[last.i]} of ${totals[last.i]} mentions ${word} (${pctText(focus[last.i]!, totals[last.i]!)})`;
    out.push(
      `Latest full ${UNIT[t.by]}, ${bucketName(last.b, t.by)}: ${lastText}` +
        (prev ? `, against ${focus[prev.i]} of ${totals[prev.i]} (${pctText(focus[prev.i]!, totals[prev.i]!)}) in ${bucketName(prev.b, t.by)}.` : "."),
    );
  }

  // Peak of the focus line.
  const peak = focus.reduce((best, v, i) => (v > focus[best]! ? i : best), 0);
  if (focus[peak]! > 0 && n > 1) out.push(`Most ${word} mentions: ${bucketName(t.buckets[peak]!, t.by)} (${focus[peak]}).`);

  if (total < CHANGE.MIN_THEME_MENTIONS) out.push(`Only ${total} mention${total === 1 ? "" : "s"} in all, so a few reviews can move the percentages a lot.`);

  // Periods that are cut short.
  const first = t.buckets[0]!;
  const lastKey = t.buckets.at(-1)!;
  const cut: string[] = [];
  if (bucketStart(first, t.by) < t.range.from) cut.push(`${trendLabel(first, t.by)} only counts from ${rangeLabel({ from: t.range.from, to: t.range.from })}`);
  if (bucketEnd(lastKey, t.by) >= t.today && t.range.to >= t.today) cut.push(`${trendLabel(lastKey, t.by)} is still in progress`);
  else if (bucketEnd(lastKey, t.by) > t.range.to) cut.push(`${trendLabel(lastKey, t.by)} only counts up to ${rangeLabel({ from: t.range.to, to: t.range.to })}`);
  if (cut.length > 0 && n > 1) out.push(`${cut.join("; ")}, so ${cut.length === 1 ? "its point is" : "their points are"} lower.`);
  return out;
}
