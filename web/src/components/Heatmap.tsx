import type { CSSProperties } from "react";
import type { GridCell } from "../lib/types";
import { formatNumber, titleCase } from "../lib/format";

/**
 * The four states a zone and resource pair can be in. Derived only from the grid's need and have values:
 * need is unallocated quantity on open requests, have is quantity in available supplies in that zone.
 */
export type CellState = "shortage" | "covered" | "nodemand" | "norecord";

export function cellState(cell: GridCell | undefined): CellState {
  if (!cell) return "norecord";
  if (cell.need > 0) return cell.gap > 0 ? "shortage" : "covered";
  return cell.have > 0 ? "nodemand" : "norecord";
}

/**
 * Shading intensity for a shortage, from 0 to 1. Logarithmic and relative to the largest gap on the page,
 * so small shortages stay distinguishable when a few very large ones are present.
 * The largest gap maps to 1. A zero or missing gap maps to 0. A larger gap never maps lower than a smaller one.
 */
export function shortageIntensity(gap: number | undefined, maxGap: number): number {
  if (gap === undefined || gap <= 0 || maxGap <= 0) return 0;
  return Math.min(1, Math.log1p(gap) / Math.log1p(maxGap));
}

const KEYS: { state: CellState; heat?: string; label: string }[] = [
  { state: "shortage", heat: "0.15", label: "Shortage, small gap" },
  { state: "shortage", heat: "1", label: "Shortage, large gap" },
  { state: "covered", label: "Held stock covers open need" },
  { state: "nodemand", label: "Stock held, no open need" },
  { state: "norecord", label: "No record" },
];

/** Key for the heat map. Shading is relative to the largest shortage on the page; numbers are units short. */
export function HeatmapLegend() {
  return (
    <div className="space-y-2">
      <ul aria-label="Key" className="flex flex-wrap gap-x-6 gap-y-2 text-sm text-fg-soft">
        {KEYS.map((key) => (
          <li key={key.label} className="flex items-center gap-2">
            <span
              aria-hidden="true"
              data-state={key.state}
              className="heat-key"
              style={key.heat ? ({ "--heat": key.heat } as CSSProperties) : undefined}
            />
            {key.label}
          </li>
        ))}
      </ul>
      <p className="text-xs text-fg-faint">
        Held means units in available supplies in that zone. A shortage in one zone can be met from another.
      </p>
    </div>
  );
}

/**
 * Resource types down the side, zones across the top. Each cell is in exactly one of four states.
 * Shortage shading is logarithmic and relative to the largest gap, so smaller shortages remain visible.
 */
export function Heatmap({ cells }: { cells: GridCell[] }) {
  const zones = [...new Set(cells.map((cell) => cell.zone))].sort();
  const types = [...new Set(cells.map((cell) => cell.resource_type))].sort();
  const lookup = new Map(cells.map((cell) => [`${cell.zone}|${cell.resource_type}`, cell]));
  const maxGap = Math.max(0, ...cells.map((cell) => cell.gap));

  return (
    <div className="overflow-x-auto">
      <table className="heat">
        <caption className="sr-only">
          Units not yet allocated and units held, by zone and resource type.
        </caption>
        <thead>
          <tr>
            <th scope="col" className="sr-only">
              Resource
            </th>
            {zones.map((zone) => (
              <th key={zone} scope="col" className="heat-head">
                {zone}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {types.map((type) => (
            <tr key={type}>
              <th scope="row" className="heat-rowhead">
                {titleCase(type)}
              </th>
              {zones.map((zone) => {
                const cell = lookup.get(`${zone}|${type}`);
                const state = cellState(cell);
                const label = `${titleCase(type)} in ${zone}`;

                let shown: string;
                let spoken: string;
                let heat = 0;

                if (cell && state === "shortage") {
                  shown = formatNumber(cell.gap);
                  spoken = `${label}: ${formatNumber(cell.need)} not yet allocated, ${formatNumber(cell.have)} held, ${formatNumber(cell.gap)} short.`;
                  heat = shortageIntensity(cell.gap, maxGap);
                } else if (cell && state === "covered") {
                  shown = "Covered";
                  spoken = `${label}: ${formatNumber(cell.need)} not yet allocated, ${formatNumber(cell.have)} held. Covered.`;
                } else if (cell && state === "nodemand") {
                  shown = "No demand";
                  spoken = `${label}: no open need, ${formatNumber(cell.have)} held.`;
                } else {
                  shown = "–";
                  spoken = `${label}: nothing recorded.`;
                }

                const style = { "--heat": heat.toFixed(3) } as CSSProperties;
                return (
                  <td key={zone} data-state={state} style={style} className="heat-cell">
                    <span aria-hidden="true" className="font-mono">
                      {shown}
                    </span>
                    <span className="sr-only">{spoken}</span>
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
