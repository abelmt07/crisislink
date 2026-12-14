import { useState } from "react";
import type { UseQueryResult } from "@tanstack/react-query";
import {
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
} from "recharts";
import { formatNumber } from "../lib/format";
import type { Match, MatchStatus } from "../lib/types";
import { RollingNumber } from "./RollingNumber";
import { Button, Skeleton } from "./ui";

type Props = {
  matches: UseQueryResult<Match[], Error>;
};

type ActiveMatchStatus = Exclude<MatchStatus, "REJECTED">;

const STATUSES = [
  {
    key: "PENDING",
    label: "Pending",
    fill: "url(#match-hatch-pending)",
    swatchClass: "pattern-hatch-pending border border-line-strong",
    barClass: "pattern-hatch-pending",
    dotClass: "bg-fg-soft",
  },
  {
    key: "CONFIRMED",
    label: "Confirmed",
    fill: "#8E7BFF",
    swatchClass: "bg-accent",
    barClass: "bg-accent",
    dotClass: "bg-accent",
  },
  {
    key: "DISPATCHED",
    label: "Dispatched",
    fill: "#4F9CF9",
    swatchClass: "bg-active",
    barClass: "bg-active",
    dotClass: "bg-active",
  },
  {
    key: "COMPLETED",
    label: "Completed",
    fill: "#3DD68C",
    swatchClass: "bg-low",
    barClass: "bg-low",
    dotClass: "bg-low",
  },
] as const satisfies readonly {
  key: ActiveMatchStatus;
  label: string;
  fill: string;
  swatchClass: string;
  barClass: string;
  dotClass: string;
}[];

type Item = {
  key: ActiveMatchStatus;
  label: string;
  fill: string;
  swatchClass: string;
  barClass: string;
  dotClass: string;
  count: number;
  pct: number;
};

type TooltipPayloadItem = {
  payload?: Item;
};

/** Distribute integer percentages using largest-remainder rounding so active rows sum to 100%. */
function largestRemainderPercentages(counts: number[]): number[] {
  const sum = counts.reduce((acc, value) => acc + value, 0);
  if (sum <= 0) return counts.map(() => 0);

  const exact = counts.map((count) => (count / sum) * 100);
  const floored = exact.map((value) => Math.floor(value));
  let remainder = 100 - floored.reduce((acc, value) => acc + value, 0);

  const order = exact
    .map((value, index) => ({
      index,
      fraction: value - floored[index],
      count: counts[index],
    }))
    .sort((a, b) => {
      if (b.fraction !== a.fraction) return b.fraction - a.fraction;
      return b.count - a.count;
    });

  for (let i = 0; i < order.length && remainder > 0; i++) {
    if (order[i].count > 0) {
      floored[order[i].index] += 1;
      remainder -= 1;
    }
  }

  return floored;
}

function DonutTooltip({
  active,
  payload,
}: {
  active?: boolean;
  payload?: TooltipPayloadItem[];
}) {
  const item = payload?.[0]?.payload;
  if (!active || !item) return null;

  return (
    <div className="rounded-xl border border-line-strong bg-raised/98 px-3 py-2 shadow-[0_14px_32px_-10px_rgba(0,0,0,0.85)] backdrop-blur-md">
      <div className="flex items-center gap-2">
        <span className={`h-2 w-2 rounded-full ${item.dotClass}`} />
        <span className="text-xs font-semibold text-fg">{item.label}</span>
      </div>
      <p className="mt-1 font-mono text-xs tabular-nums text-fg-soft">
        <span className="font-semibold text-fg">{formatNumber(item.count)}</span>{" "}
        matches · {item.pct}%
      </p>
    </div>
  );
}

const HEADING = "Match status distribution";

export function MatchDistribution({ matches }: Props) {
  const [hoveredKey, setHoveredKey] = useState<ActiveMatchStatus | null>(null);

  if (matches.isPending) {
    return (
      <section
        aria-busy="true"
        className="flex flex-col gap-4 rounded-2xl border border-line bg-panel p-5"
      >
        <h2 className="font-display text-base font-semibold text-fg">
          {HEADING}
        </h2>
        <Skeleton className="h-64" />
      </section>
    );
  }

  const failed = matches.isError;
  const hasData = matches.data !== undefined;

  if (!hasData && failed) {
    return (
      <section className="space-y-3 rounded-2xl border border-line bg-panel p-5">
        <h2 className="font-display text-base font-semibold text-fg">
          {HEADING}
        </h2>
        <p role="alert" className="text-sm text-fg-soft">
          Match counts could not be loaded.
        </p>
        <Button
          variant="ghost"
          size="sm"
          onClick={() => void matches.refetch()}
          icon={<span aria-hidden="true">↻</span>}
        >
          Try again
        </Button>
      </section>
    );
  }

  const rows = matches.data ?? [];
  const counts = STATUSES.map(
    (status) => rows.filter((row) => row.match_status === status.key).length,
  );
  const percentages = largestRemainderPercentages(counts);
  const total = counts.reduce((acc, value) => acc + value, 0);
  const rejectedCount = rows.filter((row) => row.match_status === "REJECTED").length;

  const items: Item[] = STATUSES.map((status, index) => ({
    key: status.key,
    label: status.label,
    fill: status.fill,
    swatchClass: status.swatchClass,
    barClass: status.barClass,
    dotClass: status.dotClass,
    count: counts[index],
    pct: percentages[index],
  }));

  const chartData = items.filter((item) => item.count > 0);
  const completedPct =
    items.find((item) => item.key === "COMPLETED")?.pct ?? 0;
  const hoveredItem = hoveredKey
    ? items.find((item) => item.key === hoveredKey) ?? null
    : null;

  return (
    <section
      aria-labelledby="match-distribution-heading"
      className="flex h-full flex-col justify-between gap-4 rounded-2xl border border-line bg-panel p-5"
    >
      <div className="flex items-center justify-between gap-3">
        <div>
          <h2
            id="match-distribution-heading"
            className="font-display text-base font-semibold tracking-tight text-fg"
          >
            {HEADING}
          </h2>
          <p className="mt-0.5 text-xs text-fg-faint">
            Active lifecycle
            {rejectedCount > 0
              ? ` · ${formatNumber(rejectedCount)} rejected excluded`
              : ""}
          </p>
        </div>
        <span className="inline-flex shrink-0 items-center gap-1.5 rounded-full border border-low-line bg-low-soft px-2.5 py-1 font-mono text-xs tabular-nums text-low whitespace-nowrap">
          {completedPct}% delivered
        </span>
      </div>

      {failed && (
        <div className="flex flex-wrap items-center gap-3 text-xs text-fg-soft">
          <p role="alert">Counts may be stale.</p>
          <Button variant="ghost" size="sm" onClick={() => void matches.refetch()}>
            Retry
          </Button>
        </div>
      )}

      {total === 0 ? (
        <p className="rounded-xl border border-dashed border-line-strong px-4 py-8 text-center text-sm text-fg-soft">
          No active matches recorded yet.
        </p>
      ) : (
        <div className="flex flex-1 flex-col justify-between gap-4">
          {/* Unclipped Radial / Donut Ring */}
          <div className="relative mx-auto flex h-[220px] w-[220px] shrink-0 items-center justify-center">
            <ResponsiveContainer width="100%" height="100%">
              <PieChart margin={{ top: 8, right: 8, bottom: 8, left: 8 }}>
                <defs>
                  <pattern
                    id="match-hatch-pending"
                    width="8"
                    height="8"
                    patternTransform="rotate(38)"
                    patternUnits="userSpaceOnUse"
                  >
                    <rect width="8" height="8" fill="#181D26" />
                    <line
                      x1="0"
                      y1="0"
                      x2="0"
                      y2="8"
                      stroke="rgba(226, 232, 240, 0.36)"
                      strokeWidth="2"
                    />
                  </pattern>
                </defs>
                <Pie
                  data={chartData}
                  dataKey="count"
                  nameKey="label"
                  cx="50%"
                  cy="50%"
                  innerRadius={66}
                  outerRadius={90}
                  paddingAngle={chartData.length > 1 ? 4 : 0}
                  cornerRadius={6}
                  stroke="rgba(255,255,255,0.08)"
                  strokeWidth={1}
                  isAnimationActive={false}
                  onMouseEnter={(_, index) => {
                    const entry = chartData[index];
                    if (entry) setHoveredKey(entry.key);
                  }}
                  onMouseLeave={() => setHoveredKey(null)}
                >
                  {chartData.map((entry) => (
                    <Cell
                      key={entry.key}
                      fill={entry.fill}
                      fillOpacity={
                        hoveredKey && hoveredKey !== entry.key ? 0.38 : 1
                      }
                      style={{ transition: "fill-opacity 180ms ease" }}
                    />
                  ))}
                </Pie>
                <Tooltip
                  allowEscapeViewBox={{ x: true, y: true }}
                  wrapperStyle={{ zIndex: 30, pointerEvents: "none" }}
                  content={<DonutTooltip />}
                />
              </PieChart>
            </ResponsiveContainer>

            <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center text-center">
              <RollingNumber
                value={hoveredItem ? hoveredItem.count : total}
                className="font-display text-3xl font-semibold leading-none tracking-tight text-fg tabular-nums"
              />
              <span className="mt-1 text-xs font-medium text-fg-faint">
                {hoveredItem ? `${hoveredItem.label} (${hoveredItem.pct}%)` : "Active matches"}
              </span>
            </div>
          </div>

          {/* Hairline-Divided 4-Status Lifecycle Breakdown List */}
          <ul className="divide-y divide-line border-t border-line">
            {items.map((item) => {
              const active = hoveredKey === item.key;
              return (
                <li
                  key={item.key}
                  onMouseEnter={() => setHoveredKey(item.key)}
                  onMouseLeave={() => setHoveredKey(null)}
                  className={`flex items-center gap-3 px-1 py-2.5 transition-colors ${
                    active ? "bg-raised/45" : "hover:bg-raised/30"
                  }`}
                >
                  <span className="flex w-28 shrink-0 items-center gap-2">
                    <span
                      aria-hidden="true"
                      className={`h-2.5 w-2.5 shrink-0 rounded-[3px] ${item.swatchClass}`}
                    />
                    <span
                      className={`truncate text-xs font-medium ${
                        active ? "text-fg" : "text-fg-soft"
                      }`}
                    >
                      {item.label}
                    </span>
                  </span>

                  <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-raised">
                    <div
                      className={`h-full rounded-full transition-[width] duration-500 ${item.barClass}`}
                      style={{ width: `${item.count > 0 ? Math.max(4, item.pct) : 0}%` }}
                    />
                  </div>

                  <span className="w-16 shrink-0 text-right font-mono text-xs tabular-nums text-fg">
                    {formatNumber(item.count)}
                    <span className="ml-1.5 text-fg-faint">{item.pct}%</span>
                  </span>
                </li>
              );
            })}
          </ul>
        </div>
      )}
    </section>
  );
}