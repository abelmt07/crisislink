import { formatNumber, titleCase } from "../lib/format";
import type { Fulfilment, GridCell, ZoneSituation } from "../lib/types";
import { UrgencyPill } from "./ui";

type Props = {
  zone: ZoneSituation;
  /** Undefined when the server has no fulfilment record for this zone. Shown as unavailable, never 0%. */
  fulfilment?: Fulfilment;
  /** Grid cells for this zone only. Each gap is units not yet allocated, minus units held in the zone. */
  cells: GridCell[];
};

/** The largest held-stock gaps in the zone, biggest first. */
function topGaps(cells: GridCell[], count: number): GridCell[] {
  return cells
    .filter((cell) => cell.gap > 0)
    .sort((a, b) => b.gap - a.gap)
    .slice(0, count);
}

/** One zone as an operational instrument: allocation, requested-versus-matched split, held-stock gaps and counts. */
export function ZoneInstrument({ zone, fulfilment, cells }: Props) {
  const requested = fulfilment ? Number(fulfilment.total_requested_qty) : Number.NaN;
  const matched = fulfilment ? Number(fulfilment.total_matched_qty) : Number.NaN;
  const pct = fulfilment ? Number(fulfilment.fulfillment_pct) : Number.NaN;
  const available = requested > 0 && Number.isFinite(matched) && Number.isFinite(pct);

  const matchedShare = available ? Math.min(100, Math.max(0, (matched / requested) * 100)) : 0;
  const unmatched = available ? Math.max(0, requested - matched) : 0;
  const gaps = topGaps(cells, 2);
  const headingId = `zone-${zone.zone.replace(/[^a-zA-Z0-9]+/g, "-").toLowerCase()}`;
  const hasCritical = zone.critical_requests > 0;

  return (
    <article
      data-intro="zone"
      aria-labelledby={headingId}
      className={`flex flex-col gap-5 rounded-md border bg-panel p-5 ${
        hasCritical ? "border-critical-line" : "border-line"
      }`}
    >
      <header className="flex items-center justify-between gap-3">
        <h3 id={headingId} className="font-mono text-base font-medium tracking-wide text-fg">
          {zone.zone}
        </h3>
        {hasCritical && (
          <span className="flex items-center gap-2 text-sm text-fg-soft">
            <UrgencyPill level="CRITICAL" />
            <span className="font-mono text-fg">{formatNumber(zone.critical_requests)}</span>
          </span>
        )}
      </header>

      <div className="space-y-2">
        <p className="text-sm text-fg-soft">Requested units matched</p>
        {available ? (
          <p className="font-mono text-4xl leading-none font-medium text-fg">
            {Math.round(pct)}
            <span className="text-2xl text-fg-faint">%</span>
          </p>
        ) : (
          <div>
            <p className="text-base font-medium text-fg-soft">Unavailable</p>
            <p className="text-sm text-fg-faint">No fulfilment record for this zone.</p>
          </div>
        )}
      </div>

      {available && (
        <div className="space-y-2">
          <div
            role="img"
            aria-label={`${formatNumber(matched)} of ${formatNumber(requested)} requested units matched, ${formatNumber(unmatched)} not yet matched`}
            className="flex h-2 overflow-hidden rounded-full bg-raised"
          >
            <div className="h-full bg-accent transition-[width] duration-700 ease-out-quint" style={{ width: `${matchedShare}%` }} />
            <div className="h-full bg-sand/50" style={{ width: `${100 - matchedShare}%` }} />
          </div>
          <p className="font-mono text-sm text-fg-soft">
            {formatNumber(matched)} of {formatNumber(requested)} units
          </p>
        </div>
      )}

      <div className="space-y-2">
        <p className="text-sm text-fg-soft">Held-stock gap</p>
        {cells.length === 0 ? (
          <p className="text-sm text-fg-faint">No open need or stock recorded in this zone.</p>
        ) : gaps.length === 0 ? (
          <p className="text-sm text-fg-faint">No held-stock gap recorded.</p>
        ) : (
          <ul className="flex flex-wrap gap-2">
            {gaps.map((cell) => (
              <li
                key={cell.resource_type}
                className="flex items-baseline gap-2 rounded border border-sand/40 bg-sand/10 px-2.5 py-1"
              >
                <span className="text-sm text-fg">{titleCase(cell.resource_type)}</span>
                <span className="font-mono text-sm text-fg">{formatNumber(cell.gap)}</span>
              </li>
            ))}
          </ul>
        )}
      </div>

      <p className="mt-auto border-t border-line pt-4 text-sm text-fg-soft">
        {formatNumber(Number(zone.open_requests))} open · {formatNumber(Number(zone.critical_requests))} critical ·{" "}
        {formatNumber(Number(zone.active_matches))} active matches
      </p>
    </article>
  );
}
