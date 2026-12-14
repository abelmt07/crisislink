import { Link } from "react-router-dom";
import { formatNumber } from "../lib/format";
import type { Fulfilment, GridCell, ZoneSituation } from "../lib/types";
import { buttonClasses, EmptyState } from "./ui";

type Props = {
  zones: ZoneSituation[];
  fulfilment: Fulfilment[];
  grid: GridCell[];
};

/** Metric labels. The scope is stated in each label, so no figure is read as measuring more than it does. */
export const METRIC_LABELS = {
  critical: "Critical requests",
  allocation: "Requested units matched · all statuses",
  open: "Requests not delivered/cancelled",
  matches: "Non-rejected matches · requests not delivered/cancelled",
} as const;

const NO_RECORD = "—";
const LABEL_WIDTH = 224;
const COLUMN_MIN = 176;

type Allocation = { available: true; pct: number; matched: number; requested: number } | { available: false };

type Column = {
  zone: string;
  situation?: ZoneSituation;
  allocation: Allocation;
};

const isFiniteNumber = (value: unknown): value is number => typeof value === "number" && Number.isFinite(value);

const clampPct = (value: number) => Math.min(100, Math.max(0, value));

/** Allocation from the fulfilment record. Missing data, or a zero denominator, is unavailable, never 0%. */
function allocationFrom(record: Fulfilment | undefined): Allocation {
  if (!record) return { available: false };
  const requested = Number(record.total_requested_qty);
  const matched = Number(record.total_matched_qty);
  const pct = Number(record.fulfillment_pct);
  if (!isFiniteNumber(requested) || requested <= 0 || !isFiniteNumber(matched) || !isFiniteNumber(pct)) {
    return { available: false };
  }
  return { available: true, pct: clampPct(pct), matched, requested };
}

/** The zone set is the union of all three sources, so a zone present in only one still gets a column. */
function columnsFor(zones: ZoneSituation[], fulfilment: Fulfilment[], grid: GridCell[]): Column[] {
  const situation = new Map(zones.map((zone) => [zone.zone, zone]));
  const allocation = new Map(fulfilment.map((record) => [record.zone, record]));
  const names = new Set<string>([
    ...zones.map((zone) => zone.zone),
    ...fulfilment.map((record) => record.zone),
    ...grid.map((cell) => cell.zone),
  ]);

  return [...names]
    .sort((a, b) => a.localeCompare(b, undefined, { numeric: true }))
    .map((zone) => ({
      zone,
      situation: situation.get(zone),
      allocation: allocationFrom(allocation.get(zone)),
    }));
}

/** Shown in place of a value when a source has no record for the zone. Never a zero. */
function MissingValue({ label, zone, size = "text-base" }: { label: string; zone: string; size?: string }) {
  return (
    <>
      <span aria-hidden="true" className={`font-mono text-fg-faint ${size}`}>
        {NO_RECORD}
      </span>
      <span className="sr-only">
        {label} for {zone}: no record.
      </span>
    </>
  );
}

/** Critical requests are the strongest number on the page. Red appears only when the count is above zero. */
function CriticalValue({ value, zone }: { value: number | undefined; zone: string }) {
  if (!isFiniteNumber(value)) {
    return <MissingValue label={METRIC_LABELS.critical} zone={zone} size="text-4xl" />;
  }
  return (
    <span
      className={`font-mono text-4xl leading-none font-medium ${value > 0 ? "text-critical" : "text-fg-soft"}`}
    >
      {formatNumber(value)}
    </span>
  );
}

function CountValue({ value, zone, label }: { value: number | undefined; zone: string; label: string }) {
  if (!isFiniteNumber(value)) {
    return <MissingValue label={label} zone={zone} />;
  }
  return <span className="font-mono text-base text-fg">{formatNumber(value)}</span>;
}

/** Allocation on the shared 0 to 100 scale. Unavailable data is labelled as such, with no bar. */
function AllocationValue({ allocation, zone }: { allocation: Allocation; zone: string }) {
  if (!allocation.available) {
    return (
      <div className="space-y-1">
        <p className="text-base text-fg-soft">Unavailable</p>
        <p className="sr-only">
          {METRIC_LABELS.allocation} for {zone}: no fulfilment record.
        </p>
      </div>
    );
  }

  const shown = Math.round(allocation.pct);
  return (
    <div className="space-y-2">
      <p className="font-mono text-2xl leading-none text-fg">
        {shown}
        <span className="text-base text-fg-faint">%</span>
      </p>
      <div
        role="progressbar"
        aria-label={`${zone}: ${METRIC_LABELS.allocation}`}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={shown}
        aria-valuetext={`${shown} percent`}
        className="h-2 overflow-hidden rounded-full bg-raised"
      >
        <div
          className="h-full rounded-full bg-accent transition-[width] duration-700 ease-out-quint"
          style={{ width: `${allocation.pct}%` }}
        />
      </div>
      <p className="font-mono text-xs text-fg-faint">
        {formatNumber(allocation.matched)} of {formatNumber(allocation.requested)} units
      </p>
    </div>
  );
}

/**
 * Zones as aligned columns, metrics as rows. Wide screens get a table that scrolls horizontally when needed.
 * Narrow screens get one stacked block per zone, with the same values and labels.
 */
export function ZoneComparison({ zones, fulfilment, grid }: Props) {
  const columns = columnsFor(zones, fulfilment, grid);

  if (columns.length === 0) {
    return (
      <EmptyState
        title="No zones yet"
        body="Zones appear once an organisation has a request or a supply in them."
        action={
          <Link to="/log" className={buttonClasses("secondary")}>
            Add data
          </Link>
        }
      />
    );
  }

  return (
    <>
      <div className="hidden overflow-x-auto md:block">
        <table
          className="w-full border-collapse text-left"
          style={{ minWidth: `${LABEL_WIDTH + columns.length * COLUMN_MIN}px` }}
        >
          <caption className="sr-only">Zone comparison, one column per zone.</caption>
          <thead>
            <tr>
              <th scope="col" className="sr-only">
                Measure
              </th>
              {columns.map((column) => (
                <th
                  key={column.zone}
                  scope="col"
                  className="border-b border-line px-4 pb-3 text-left font-mono text-sm font-medium text-fg"
                >
                  {column.zone}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            <tr>
              <th scope="row" className="w-56 py-5 pr-4 align-top text-sm font-medium text-fg-soft">
                {METRIC_LABELS.critical}
              </th>
              {columns.map((column) => (
                <td key={column.zone} className="px-4 py-5 align-top">
                  <CriticalValue value={column.situation?.critical_requests} zone={column.zone} />
                </td>
              ))}
            </tr>
            <tr className="border-t border-line">
              <th scope="row" className="w-56 py-4 pr-4 align-top text-sm font-medium text-fg-soft">
                {METRIC_LABELS.allocation}
              </th>
              {columns.map((column) => (
                <td key={column.zone} className="px-4 py-4 align-top">
                  <AllocationValue allocation={column.allocation} zone={column.zone} />
                </td>
              ))}
            </tr>
            <tr className="border-t border-line">
              <th scope="row" className="w-56 py-4 pr-4 align-top text-sm font-medium text-fg-soft">
                {METRIC_LABELS.open}
              </th>
              {columns.map((column) => (
                <td key={column.zone} className="px-4 py-4 align-top">
                  <CountValue value={column.situation?.open_requests} zone={column.zone} label={METRIC_LABELS.open} />
                </td>
              ))}
            </tr>
            <tr className="border-t border-line">
              <th scope="row" className="w-56 py-4 pr-4 align-top text-sm font-medium text-fg-soft">
                {METRIC_LABELS.matches}
              </th>
              {columns.map((column) => (
                <td key={column.zone} className="px-4 py-4 align-top">
                  <CountValue
                    value={column.situation?.active_matches}
                    zone={column.zone}
                    label={METRIC_LABELS.matches}
                  />
                </td>
              ))}
            </tr>
          </tbody>
        </table>
      </div>

      <div className="space-y-4 md:hidden">
        {columns.map((column, index) => (
          <article
            key={column.zone}
            aria-labelledby={`zone-card-${index}`}
            className="space-y-5 rounded-md border border-line bg-panel p-4"
          >
            <h3 id={`zone-card-${index}`} className="font-mono text-base text-fg">
              {column.zone}
            </h3>
            <dl className="space-y-5">
              <div className="space-y-1">
                <dt className="text-sm text-fg-soft">{METRIC_LABELS.critical}</dt>
                <dd>
                  <CriticalValue value={column.situation?.critical_requests} zone={column.zone} />
                </dd>
              </div>
              <div className="space-y-2">
                <dt className="text-sm text-fg-soft">{METRIC_LABELS.allocation}</dt>
                <dd>
                  <AllocationValue allocation={column.allocation} zone={column.zone} />
                </dd>
              </div>
              <div className="space-y-1">
                <dt className="text-sm text-fg-soft">{METRIC_LABELS.open}</dt>
                <dd>
                  <CountValue value={column.situation?.open_requests} zone={column.zone} label={METRIC_LABELS.open} />
                </dd>
              </div>
              <div className="space-y-1">
                <dt className="text-sm text-fg-soft">{METRIC_LABELS.matches}</dt>
                <dd>
                  <CountValue
                    value={column.situation?.active_matches}
                    zone={column.zone}
                    label={METRIC_LABELS.matches}
                  />
                </dd>
              </div>
            </dl>
          </article>
        ))}
      </div>
    </>
  );
}
