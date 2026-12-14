import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { motion, useReducedMotion } from "motion/react";
import {
  ArrowClockwise,
  CheckCircle,
  WarningCircle,
} from "@phosphor-icons/react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { get } from "../lib/api";
import { formatNumber, formatTime } from "../lib/format";
import type { CommandSnapshot, Fulfilment, Match } from "../lib/types";
import { Button, ErrorState, Skeleton } from "../components/ui";
import { RollingNumber } from "../components/RollingNumber";
import { ActivityList } from "../components/ActivityList";
import { MatchDistribution } from "../components/MatchDistribution";
import { RegionalSituation } from "../components/RegionalSituation";
import { QueueTable } from "../components/QueueTable";

const QUEUE_PREVIEW = 7;
const ACTIVITY_PREVIEW = 6;

const pageVariants = {
  hidden: {},
  visible: {
    transition: {
      staggerChildren: 0.08,
      delayChildren: 0.03,
    },
  },
};

const sectionVariants = {
  hidden: {
    opacity: 0,
    y: 14,
  },
  visible: {
    opacity: 1,
    y: 0,
    transition: {
      duration: 0.4,
      ease: [0.22, 1, 0.36, 1] as const,
    },
  },
};

export default function CommandPage() {
  const reduceMotion = useReducedMotion();

  const query = useQuery({
    queryKey: ["command"],
    queryFn: () => get<CommandSnapshot>("/api/command"),
    refetchInterval: 15_000,
  });

  const matches = useQuery({
    queryKey: ["matches"],
    queryFn: () => get<Match[]>("/api/matches"),
    refetchInterval: 15_000,
  });

  const data = query.data;
  const updatedAt = query.dataUpdatedAt
    ? new Date(query.dataUpdatedAt).toISOString()
    : undefined;

  const activeMatchesCount = matches.data
    ? matches.data.filter((match) => match.match_status !== "REJECTED").length
    : data
      ? Number(data.totals.active_matches) || 0
      : 0;

  return (
    <div className="space-y-5">
      <Header
        summary={data ? summarise(data) : "Loading operational snapshot"}
        critical={Boolean(data && data.totals.critical_requests > 0)}
        updatedAt={updatedAt}
        refreshing={query.isFetching || matches.isFetching}
        onRefresh={() => {
          void query.refetch();
          void matches.refetch();
        }}
      />

      {query.isError && (
        <ErrorState
          message={
            query.error instanceof Error
              ? query.error.message
              : "The API could not be reached."
          }
          onRetry={() => void query.refetch()}
        />
      )}

      {query.isPending && <CommandSkeleton />}

      {data && (
        <motion.div
          variants={pageVariants}
          initial={reduceMotion ? false : "hidden"}
          animate="visible"
          className="space-y-4"
        >
          {/* Top Bento Row: Hero Critical Card + Metric Tiles | Zone Demand & Allocation Trend */}
          <motion.div
            variants={sectionVariants}
            className="grid gap-4 xl:grid-cols-[minmax(0,1.02fr)_minmax(0,1.48fr)] xl:items-stretch"
          >
            <HeroColumn
              totals={data.totals}
              zones={data.zones}
              activeMatchesCount={activeMatchesCount}
            />
            <FulfilmentVelocityChart fulfilment={data.fulfilment} />
          </motion.div>

          {/* Middle Bento Row: Regional Operations + Match Distribution Donut */}
          <motion.div
            variants={sectionVariants}
            className="grid gap-4 xl:grid-cols-[minmax(0,1.5fr)_minmax(340px,1fr)] xl:items-stretch"
          >
            <RegionalSituation
              zones={data.zones}
              grid={data.grid}
              queue={data.queue}
            />
            <MatchDistribution matches={matches} />
          </motion.div>

          {/* Bottom Bento Row: Allocation Queue + Recent Activity */}
          <motion.div
            variants={sectionVariants}
            className="grid min-w-0 gap-4 xl:grid-cols-[minmax(0,1fr)_350px] xl:items-start"
          >
            <QueueTable
              rows={data.queue.slice(0, QUEUE_PREVIEW)}
              matches={matches.data}
            />
            <Activity events={data.events.slice(0, ACTIVITY_PREVIEW)} />
          </motion.div>
        </motion.div>
      )}
    </div>
  );
}

function summarise(data: CommandSnapshot): string {
  const critical = Number(data.totals.critical_requests) || 0;
  const open = Number(data.totals.open_requests) || 0;
  const zonesWithCritical = data.zones.filter(
    (zone) => Number(zone.critical_requests) > 0,
  ).length;

  if (critical > 0) {
    if (zonesWithCritical > 0) {
      return `${formatNumber(critical)} critical across ${zonesWithCritical} ${
        zonesWithCritical === 1 ? "zone" : "zones"
      }`;
    }
    return `${formatNumber(critical)} critical`;
  }

  if (open > 0) {
    return `${formatNumber(open)} open · 0 critical`;
  }

  return "All queues clear";
}

function Header({
  summary,
  critical,
  updatedAt,
  refreshing,
  onRefresh,
}: {
  summary: string;
  critical: boolean;
  updatedAt?: string;
  refreshing: boolean;
  onRefresh: () => void;
}) {
  return (
    <header className="flex flex-wrap items-center justify-between gap-4">
      <div className="flex flex-wrap items-center gap-3">
        <h1 className="font-display text-2xl font-semibold tracking-tight text-fg sm:text-3xl">
          Command
        </h1>
        <span
          aria-live="polite"
          className={`inline-flex items-center rounded-full border px-3 py-1 text-xs font-medium whitespace-nowrap ${
            critical
              ? "border-critical-line bg-critical-soft text-critical"
              : "border-line bg-panel text-fg-soft"
          }`}
        >
          {summary}
        </span>
      </div>

      <div className="flex items-center gap-2.5">
        <div className="flex h-8 items-center gap-2 rounded-full border border-line bg-panel px-3">
          <span
            aria-hidden="true"
            className={`size-2 rounded-full ${refreshing ? "bg-sand" : "bg-low"}`}
          />
          <time className="font-mono text-xs tabular-nums text-fg-faint">
            {updatedAt ? formatTime(updatedAt) : "Syncing"}
          </time>
        </div>

        <Button
          variant="secondary"
          size="sm"
          loading={refreshing}
          onClick={onRefresh}
          icon={<ArrowClockwise size={14} aria-hidden="true" />}
          className="rounded-full px-3.5"
        >
          Refresh
        </Button>
      </div>
    </header>
  );
}

function HeroColumn({
  totals,
  zones,
  activeMatchesCount,
}: {
  totals: CommandSnapshot["totals"];
  zones: CommandSnapshot["zones"];
  activeMatchesCount: number;
}) {
  const hasCritical = totals.critical_requests > 0;
  const criticalShare =
    totals.open_requests > 0
      ? Math.min(
          100,
          Math.round((totals.critical_requests / totals.open_requests) * 100),
        )
      : 0;

  const criticalZones = zones
    .filter((zone) => zone.critical_requests > 0)
    .sort((a, b) => b.critical_requests - a.critical_requests);

  const visibleCriticalZones = criticalZones.slice(0, 4);
  const extraCriticalZones = Math.max(
    0,
    criticalZones.length - visibleCriticalZones.length,
  );

  const compactMetrics = [
    {
      label: "Open requests",
      value: Number(totals.open_requests) || 0,
      dotTone: "bg-accent",
    },
    {
      label: "Active matches",
      value: activeMatchesCount,
      dotTone: "bg-active",
    },
    {
      label: "Units matched",
      value: Number(totals.matched_qty) || 0,
      dotTone: "bg-low",
    },
  ];

  return (
    <div className="flex min-w-0 flex-col gap-3">
      {/* Hero Card: Critical requests */}
      <section
        aria-label="Critical requests"
        className={`relative flex flex-1 flex-col justify-between overflow-hidden rounded-2xl border bg-panel ${
          hasCritical ? "border-critical-line/70" : "border-line"
        }`}
      >
        <div
          aria-hidden="true"
          className={`pointer-events-none absolute inset-0 bg-dot-matrix opacity-70 ${
            hasCritical
              ? "bg-[radial-gradient(ellipse_at_top_left,rgba(242,104,114,0.16),transparent_62%)]"
              : "bg-[radial-gradient(ellipse_at_top_left,rgba(142,123,255,0.12),transparent_62%)]"
          }`}
        />

        <div className="relative flex flex-1 flex-col justify-between gap-4 px-5 py-5">
          <div className="flex items-start justify-between gap-3">
            <div>
              <p className="text-sm font-semibold text-fg">Critical requests</p>
              <p className="mt-0.5 text-xs text-fg-faint">
                Immediate allocation priority
              </p>
            </div>

            {hasCritical ? (
              <span className="inline-flex shrink-0 items-center gap-1.5 rounded-full border border-critical-line bg-critical-soft px-2.5 py-1 text-xs font-medium text-critical whitespace-nowrap">
                <WarningCircle size={13} weight="fill" aria-hidden="true" />
                Action required
              </span>
            ) : (
              <span className="inline-flex shrink-0 items-center gap-1.5 rounded-full border border-low-line bg-low-soft px-2.5 py-1 text-xs font-medium text-low whitespace-nowrap">
                <CheckCircle size={13} weight="fill" aria-hidden="true" />
                Clear
              </span>
            )}
          </div>

          <div className="space-y-3">
            <div className="flex flex-wrap items-baseline gap-x-3.5 gap-y-1">
              <RollingNumber
                value={totals.critical_requests}
                className={`block font-display text-5xl font-semibold leading-none tracking-tight tabular-nums ${
                  hasCritical ? "text-critical" : "text-fg"
                }`}
              />
              {totals.open_requests > 0 && (
                <span className="font-mono text-xs tabular-nums text-fg-soft">
                  {criticalShare}% of {formatNumber(totals.open_requests)} open
                </span>
              )}
            </div>

            {totals.open_requests > 0 && (
              <div
                role="img"
                aria-label={`${criticalShare}% of open requests are critical`}
                className="flex h-2.5 w-full gap-1 overflow-hidden rounded-md bg-raised/90 p-0.5"
              >
                {totals.critical_requests > 0 && (
                  <div
                    className="h-full rounded-[3px] bg-critical transition-[width] duration-500"
                    style={{ width: `${Math.max(4, criticalShare)}%` }}
                  />
                )}
                <div className="pattern-hatch-pending h-full flex-1 rounded-[3px]" />
              </div>
            )}
          </div>
        </div>

        {/* Affected critical zone chips */}
        <div className="relative border-t border-line bg-raised/55 px-5 py-2.5">
          {visibleCriticalZones.length > 0 ? (
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-1.5">
                {visibleCriticalZones.map((zone) => (
                  <div
                    key={zone.zone}
                    className="inline-flex items-center gap-1.5 rounded-full border border-line bg-panel/90 px-2.5 py-0.5 text-xs"
                  >
                    <span className="max-w-[110px] truncate text-fg-soft">
                      {zone.zone}
                    </span>
                    <span className="font-mono font-semibold tabular-nums text-critical">
                      {formatNumber(zone.critical_requests)}
                    </span>
                  </div>
                ))}
                {extraCriticalZones > 0 && (
                  <span className="font-mono text-xs text-fg-faint">
                    +{extraCriticalZones}
                  </span>
                )}
              </div>

              <span className="font-mono text-[11px] tabular-nums text-fg-muted">
                {criticalZones.length}{" "}
                {criticalZones.length === 1 ? "zone" : "zones"}
              </span>
            </div>
          ) : (
            <p className="text-xs text-fg-faint">No critical zone backlog</p>
          )}
        </div>
      </section>

      {/* Compact 3-Metric Row */}
      <div className="grid grid-cols-3 gap-3">
        {compactMetrics.map((item) => (
          <div
            key={item.label}
            className="flex min-w-0 flex-col justify-between rounded-2xl border border-line bg-panel px-4 py-3.5 transition-colors hover:border-line-strong"
          >
            <div className="flex items-center gap-2">
              <span
                aria-hidden="true"
                className={`h-2 w-2 shrink-0 rounded-full ${item.dotTone}`}
              />
              <span className="truncate text-xs font-medium text-fg-faint">
                {item.label}
              </span>
            </div>
            <RollingNumber
              value={item.value}
              className="mt-2 font-display text-2xl font-semibold leading-none tracking-tight tabular-nums text-fg"
            />
          </div>
        ))}
      </div>
    </div>
  );
}

type ChartMode = "units" | "requests";

type FulfilmentChartPoint = {
  zone: string;
  requested: number;
  matched: number;
  pct: number;
};

function ChartTooltip({
  active,
  payload,
  label,
  mode,
}: {
  active?: boolean;
  payload?: Array<{ payload?: FulfilmentChartPoint }>;
  label?: string;
  mode: ChartMode;
}) {
  const point = payload?.[0]?.payload;
  if (!active || !point) return null;

  const gap = Math.max(0, point.requested - point.matched);

  return (
    <div className="rounded-xl border border-line-strong bg-raised/98 px-3.5 py-2.5 shadow-[0_18px_40px_-12px_rgba(0,0,0,0.88)] backdrop-blur-md">
      <div className="flex items-center justify-between gap-5 border-b border-line pb-1.5">
        <span className="text-xs font-semibold text-fg">{label}</span>
        <span className="font-mono text-xs tabular-nums text-low">
          {point.pct}% met
        </span>
      </div>
      <div className="mt-2 space-y-1.5 text-xs">
        <div className="flex items-center justify-between gap-6">
          <span className="inline-flex items-center gap-1.5 text-fg-soft">
            <span className="h-2 w-2 rounded-full bg-accent" />
            {mode === "units" ? "Requested qty" : "Total requests"}
          </span>
          <span className="font-mono font-semibold tabular-nums text-fg">
            {formatNumber(point.requested)}
          </span>
        </div>
        <div className="flex items-center justify-between gap-6">
          <span className="inline-flex items-center gap-1.5 text-fg-soft">
            <span className="h-2 w-2 rounded-full bg-low" />
            {mode === "units" ? "Matched qty" : "Total matches"}
          </span>
          <span className="font-mono font-semibold tabular-nums text-fg">
            {formatNumber(point.matched)}
          </span>
        </div>
        {gap > 0 && (
          <div className="flex items-center justify-between gap-6 border-t border-line pt-1">
            <span className="text-fg-faint">Unallocated gap</span>
            <span className="font-mono font-semibold tabular-nums text-sand">
              {formatNumber(gap)}
            </span>
          </div>
        )}
      </div>
    </div>
  );
}

function FulfilmentVelocityChart({
  fulfilment,
}: {
  fulfilment: Fulfilment[];
}) {
  const [mode, setMode] = useState<ChartMode>("units");

  const chartData: FulfilmentChartPoint[] = fulfilment.map((item) => ({
    zone: item.zone,
    requested:
      mode === "units" ? item.total_requested_qty : item.total_requests,
    matched: mode === "units" ? item.total_matched_qty : item.total_matches,
    pct: Math.round(item.fulfillment_pct),
  }));

  const totalRequested = chartData.reduce((s, d) => s + d.requested, 0);
  const totalMatched = chartData.reduce((s, d) => s + d.matched, 0);
  const overallPct =
    totalRequested > 0 ? Math.round((totalMatched / totalRequested) * 100) : 0;

  return (
    <section
      aria-labelledby="velocity-chart-heading"
      className="flex min-w-0 flex-col justify-between gap-4 rounded-2xl border border-line bg-panel p-5"
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="flex flex-wrap items-center gap-2.5">
            <h2
              id="velocity-chart-heading"
              className="font-display text-base font-semibold tracking-tight text-fg"
            >
              Zone demand & allocation
            </h2>
            <span className="inline-flex items-center rounded-full border border-low-line bg-low-soft px-2.5 py-0.5 font-mono text-[11px] tabular-nums text-low">
              {overallPct}% covered
            </span>
          </div>
          <div className="mt-1.5 flex items-center gap-4 text-xs text-fg-faint">
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2 w-2 rounded-full bg-accent" />
              Requested
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2 w-2 rounded-full bg-low" />
              Matched
            </span>
          </div>
        </div>

        {/* Mode Segmented Pill */}
        <div
          role="group"
          aria-label="Chart metric"
          className="inline-flex rounded-full border border-line bg-canvas/85 p-1"
        >
          {(
            [
              { key: "units", label: "Units" },
              { key: "requests", label: "Requests" },
            ] as const
          ).map((option) => (
            <button
              key={option.key}
              type="button"
              onClick={() => setMode(option.key)}
              className={`rounded-full border px-3 py-1 text-xs font-medium transition-colors whitespace-nowrap ${
                mode === option.key
                  ? "border-line-strong bg-raised text-fg"
                  : "border-transparent text-fg-faint hover:text-fg-soft"
              }`}
            >
              {option.label}
            </button>
          ))}
        </div>
      </div>

      {chartData.length === 0 ? (
        <div className="flex h-60 items-center justify-center rounded-xl border border-dashed border-line-strong text-sm text-fg-faint">
          No regional fulfilment telemetry yet.
        </div>
      ) : (
        <div className="h-60 w-full min-w-0">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart
              data={chartData}
              margin={{ top: 10, right: 12, left: -12, bottom: 0 }}
              barGap={6}
              barCategoryGap="24%"
            >
              <defs>
                <linearGradient id="bar-requested" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="#9D8CFF" stopOpacity={0.98} />
                  <stop offset="100%" stopColor="#7260E6" stopOpacity={0.82} />
                </linearGradient>
                <linearGradient id="bar-matched" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="#4DE49B" stopOpacity={0.98} />
                  <stop offset="100%" stopColor="#26B36E" stopOpacity={0.82} />
                </linearGradient>
              </defs>

              <CartesianGrid
                stroke="rgba(255,255,255,0.06)"
                strokeDasharray="3 4"
                vertical={false}
              />

              <XAxis
                dataKey="zone"
                axisLine={false}
                tickLine={false}
                tick={{ fill: "#929CAD", fontSize: 11 }}
                dy={8}
              />

              <YAxis
                axisLine={false}
                tickLine={false}
                tick={{ fill: "#929CAD", fontSize: 11 }}
                tickFormatter={(value: number) => formatNumber(value)}
                width={52}
              />

              <Tooltip
                cursor={{
                  fill: "rgba(255,255,255,0.04)",
                  radius: 8,
                }}
                wrapperStyle={{ zIndex: 30, pointerEvents: "none" }}
                content={<ChartTooltip mode={mode} />}
              />

              <Bar
                dataKey="requested"
                name="Requested"
                fill="url(#bar-requested)"
                radius={[6, 6, 2, 2]}
                maxBarSize={32}
                isAnimationActive={false}
              />

              <Bar
                dataKey="matched"
                name="Matched"
                fill="url(#bar-matched)"
                radius={[6, 6, 2, 2]}
                maxBarSize={32}
                isAnimationActive={false}
              />
            </BarChart>
          </ResponsiveContainer>
        </div>
      )}
    </section>
  );
}

function Activity({ events }: { events: CommandSnapshot["events"] }) {
  return (
    <section
      aria-labelledby="activity-heading"
      className="min-w-0 space-y-3 rounded-2xl border border-line bg-panel p-5"
    >
      <div className="flex items-center justify-between gap-3">
        <div>
          <h2
            id="activity-heading"
            className="font-display text-base font-semibold tracking-tight text-fg"
          >
            Recent activity
          </h2>
          <p className="mt-0.5 text-xs text-fg-faint">
            Latest {Math.min(ACTIVITY_PREVIEW, events.length)} events
          </p>
        </div>
      </div>
      <ActivityList events={events} />
    </section>
  );
}

function CommandSkeleton() {
  return (
    <div
      aria-busy="true"
      aria-label="Loading the command view"
      className="space-y-5"
    >
      <div className="grid gap-5 xl:grid-cols-[1.02fr_1.48fr]">
        <Skeleton className="h-72 rounded-2xl" />
        <Skeleton className="h-72 rounded-2xl" />
      </div>

      <div className="grid gap-5 xl:grid-cols-[1.55fr_0.95fr]">
        <Skeleton className="h-96 rounded-2xl" />
        <Skeleton className="h-96 rounded-2xl" />
      </div>

      <div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_350px]">
        <Skeleton className="h-80 rounded-2xl" />
        <Skeleton className="h-80 rounded-2xl" />
      </div>
    </div>
  );
}
