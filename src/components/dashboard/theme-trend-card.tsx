"use client";

import Box from "@mui/material/Box";
import Grid from "@mui/material/Grid";
import Button from "@mui/material/Button";
import MenuItem from "@mui/material/MenuItem";
import TextField from "@mui/material/TextField";
import Typography from "@mui/material/Typography";
import { useTheme } from "@mui/material/styles";
import FileDownloadOutlinedIcon from "@mui/icons-material/FileDownloadOutlined";
import { LineChart } from "@mui/x-charts/LineChart";
import { useMemo } from "react";
import { axisSx, CHART_MARGIN } from "@/lib/chart";
import { useThemeTrend } from "@/lib/client/hooks";
import { csvRow } from "@/lib/export/reviews-csv";
import { HELP } from "@/lib/insights/help";
import { THEMES, type ThemeKey } from "@/lib/insights/themes";
import { TREND_BY_LABELS, TREND_BYS, trendLabel, trendReadout, type TrendBy } from "@/lib/insights/trend";
import { DASHBOARD_TIME_ZONE, rangeLabel, todayIn } from "@/lib/insights/date-ranges";
import type { InsightsQuery, ThemeTrend } from "@/lib/schemas/insights";
import { ToggleSelect } from "@/components/ui/toggle-select";
import { RetryAlert } from "@/components/ui/retry-alert";
import { BulletList, SectionCard } from "./section-card";

export interface TrendChoices {
  theme: ThemeKey;
  by: TrendBy | "auto";
  year: string;
}

/** The Dashboard filters with the period replaced by one calendar year (to today when it is the current year). */
export function yearFilters(filters: Partial<InsightsQuery>, year: string): Partial<InsightsQuery> {
  const today = todayIn(DASHBOARD_TIME_ZONE);
  const end = `${year}-12-31`;
  return {
    ...filters,
    range: undefined,
    months: undefined,
    from: `${year}-01-01`,
    to: end < today ? end : today,
  };
}
const FEELINGS = ["positive", "negative", "mixed"] as const;
const NAMES = {
  positive: "Positive mentions",
  negative: "Negative mentions",
  mixed: "Mixed mentions",
} as const;

/** Chart data as CSV rows: one per bucket, mention counts. Built from what is on screen (no server round trip). */
export function trendCsv(trend: ThemeTrend, key: ThemeKey): string {
  const t = trend.themes.find((x) => x.key === key);
  if (!t) return "";
  const head = ["Period", "Theme", "Positive", "Mixed", "Negative", "Total mentions"];
  const rows = trend.buckets.map((b, i) => {
    const [p, m, n] = [t.positive[i]!, t.mixed[i]!, t.negative[i]!];
    const total = p + m + n;
    return csvRow([trendLabel(b, trend.by), t.label, p, m, n, total]);
  });
  // BOM so Excel opens the file as UTF-8.
  return "\uFEFF" + csvRow(head) + rows.join("");
}

function download(name: string, text: string) {
  const url = URL.createObjectURL(new Blob([text], { type: "text/csv;charset=utf-8" }));
  const a = Object.assign(document.createElement("a"), {
    href: url,
    download: name,
  });
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

/** The three lines. Props are memoised: MUI X Charts recomputes its layout whenever a new axis or series array arrives. */
function TrendChart({ trend, theme }: { trend: ThemeTrend; theme: ThemeKey }) {
  const palette = useTheme().palette;
  const props = useMemo(() => {
    const t = trend.themes.find((x) => x.key === theme)!;
    const totals = trend.buckets.map((_, i) => t.positive[i]! + t.mixed[i]! + t.negative[i]!);
    const colors = {
      positive: palette.success.main,
      negative: palette.error.main,
      mixed: palette.warning.main,
    };
    // One year of months reads as "Jun, Jul, ..."; weeks as their Monday. The tooltip always names the full bucket.
    const short = trend.by === "week" || (trend.by === "month" && new Set(trend.buckets.map((b) => b.slice(0, 4))).size === 1);
    return {
      xAxis: [
        {
          scaleType: "point" as const,
          data: trend.buckets,
          height: 32,
          valueFormatter: (b: string, ctx: { location: string }) => trendLabel(b, trend.by, short && ctx.location !== "tooltip"),
        },
      ],
      yAxis: [
        {
          min: 0,
          width: 44,
          tickMinStep: 1,
        },
      ],
      series: FEELINGS.map((f) => ({
        id: f,
        label: NAMES[f],
        color: colors[f],
        data: t[f],
        curve: "monotoneX" as const,
        shape: "circle" as const,
        showMark: trend.buckets.length <= 40,
        valueFormatter: (_v: number | null, { dataIndex: i }: { dataIndex: number }) => {
          return `${t[f][i]!.toLocaleString()} of ${totals[i]!.toLocaleString()} mentions`;
        },
      })),
    };
  }, [trend, theme, palette]);
  return (
    <LineChart
      height={300}
      {...props}
      grid={GRID}
      margin={MARGIN}
      slotProps={SLOTS}
      sx={(t) => ({
        ...axisSx(t),
        "& .MuiLineElement-root, & .MuiLineChart-line": { strokeWidth: 2 },
      })}
    />
  );
}
const GRID = { horizontal: true };
const MARGIN = { ...CHART_MARGIN, right: 28 };
const SLOTS = {
  legend: { position: { vertical: "bottom", horizontal: "center" } },
} as const;

/** "between Sep 12, 2026 and Nov 23, 2026", or "on Nov 23, 2026" for one day. */
const periodPhrase = (r: { from: string; to: string }) =>
  r.from === r.to ? `on ${rangeLabel(r)}` : `between ${rangeLabel({ from: r.from, to: r.from })} and ${rangeLabel({ from: r.to, to: r.to })}`;

/** Review Intelligence: positive, negative and mixed mentions of one theme over time. */
export function ThemeTrendCard({
  filters,
  theme: themeProp,
  by: byProp,
  year: yearProp,
  onChange,
}: {
  /** The Dashboard filters (period, client, region, ...). */
  filters: Partial<InsightsQuery>;
  theme: ThemeKey;
  by: TrendBy | "auto";
  /** A calendar year that replaces the Dashboard period for this chart; "" = follow the period. */
  year: string;
  onChange: (next: Partial<TrendChoices>) => void;
}) {
  // The dropdowns must never receive undefined (MUI warns when a Select switches from uncontrolled to controlled), e.g.
  // when the page's state predates one of these settings after a hot reload. Missing values fall back to the defaults.
  const theme: ThemeKey = themeProp ?? "waiting";
  const by: TrendBy | "auto" = byProp ?? "auto";
  const year: string = yearProp ?? "";
  // A chosen year replaces the period with that calendar year (up to today for the current one). Extra filters
  // (granularity) are dropped by the route's schema.
  const trend = useThemeTrend({
    ...(year ? yearFilters(filters, year) : filters),
    by,
  });
  const data = trend.data;
  const series = data?.themes.find((t) => t.key === theme);
  const totals = data && series ? data.buckets.map((_, i) => series.positive[i]! + series.mixed[i]! + series.negative[i]!) : [];
  const slug = (series?.label ?? theme)
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");

  const readout = data && series ? trendReadout(data, series, year ? `in ${year}` : periodPhrase(data.range)) : null;

  return (
    <Grid container spacing={2}>
      <Grid size={{ xs: 12, lg: 8 }}>
        <SectionCard
          title="Review Theme Trends"
          subtitle="Positive, negative and mixed mentions over time."
          info={HELP.themeTrend}
          action={
            <Button
              size="small"
              variant="outlined"
              startIcon={<FileDownloadOutlinedIcon />}
              disabled={!data || !series}
              onClick={() =>
                data && download(`theme-trend-${slug}${year ? `-${year}` : ""}-${TREND_BY_LABELS[data.by].toLowerCase()}.csv`, trendCsv(data, theme))
              }
            >
              Export
            </Button>
          }
        >
          <Box
            sx={{
              display: "flex",
              flexWrap: "wrap",
              gap: 2,
              alignItems: "flex-end",
              mb: 2,
            }}
          >
            <TextField
              select
              size="small"
              label="Review theme"
              value={theme}
              onChange={(e) => onChange({ theme: e.target.value as ThemeKey })}
              sx={{ minWidth: 220, flex: "1 1 220px", maxWidth: 360 }}
            >
              {THEMES.map((t) => (
                <MenuItem key={t.key} value={t.key}>
                  {t.label}
                </MenuItem>
              ))}
            </TextField>
            <TextField
              select
              size="small"
              label="Year"
              value={year}
              onChange={(e) => onChange({ year: e.target.value })}
              sx={{ minWidth: 170 }}
              slotProps={{
                select: { displayEmpty: true },
                inputLabel: { shrink: true },
              }}
            >
              <MenuItem value="">Dashboard period</MenuItem>
              {/* Keep a year from the link selectable even when it has no reviews for these filters. */}
              {[...new Set([...(data?.years ?? []), ...(year ? [Number(year)] : [])])]
                .sort((a, b) => b - a)
                .map((y) => (
                  <MenuItem key={y} value={String(y)}>
                    {y}
                  </MenuItem>
                ))}
            </TextField>
            <Box>
              <Typography
                variant="caption"
                color="text.secondary"
                component="div"
                sx={{
                  mb: 0.5,
                  height: 20,
                  display: "flex",
                  alignItems: "center",
                }}
              >
                Time grouping
              </Typography>
              <ToggleSelect
                label="Time grouping"
                value={data?.by ?? (by === "auto" ? "month" : by)}
                options={TREND_BYS.map((b) => ({
                  value: b,
                  label: TREND_BY_LABELS[b],
                }))}
                disabled={data ? TREND_BYS.filter((b) => !data.allowed.includes(b)) : []}
                onChange={(b) => onChange({ by: b })}
              />
            </Box>
          </Box>

          {year && (
            <Typography variant="caption" color="text.secondary" component="p" sx={{ mt: -1, mb: 1.5 }}>
              Showing {year}
              {year === todayIn(DASHBOARD_TIME_ZONE).slice(0, 4) ? " so far" : " (January to December)"}. The Period filter does not apply to this
              chart while a year is chosen; the other filters do.
            </Typography>
          )}

          {trend.isError ? (
            <RetryAlert what="the theme trends" onRetry={() => void trend.refetch()} />
          ) : !data || !series ? (
            <Box sx={{ height: 300 }} />
          ) : totals.every((n) => n === 0) ? (
            <Typography variant="body2" color="text.secondary" sx={{ py: 6, textAlign: "center" }}>
              No mentions of {series.label} in {year || "this period"}.
            </Typography>
          ) : (
            <Box
              sx={{
                opacity: trend.isPlaceholderData ? 0.6 : 1,
                transition: "opacity 150ms",
              }}
            >
              <TrendChart trend={data} theme={theme} />
            </Box>
          )}
        </SectionCard>
      </Grid>
      <Grid size={{ xs: 12, lg: 4 }}>
        <SectionCard
          title="What the trend shows"
          info={HELP.trendReadout}
          subtitle={series ? `${series.label}, written from the chart's figures.` : undefined}
        >
          {readout ? (
            <Box
              sx={{
                opacity: trend.isPlaceholderData ? 0.6 : 1,
                transition: "opacity 150ms",
              }}
            >
              <BulletList items={readout} />
            </Box>
          ) : (
            <Typography variant="body2" color="text.secondary">
              {trend.isError ? "Could not load the trend." : "Loading…"}
            </Typography>
          )}
        </SectionCard>
      </Grid>
    </Grid>
  );
}
