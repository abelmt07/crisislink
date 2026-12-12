import type { CSSProperties } from "react";
import type { GridCell } from "../lib/types";
import { formatNumber, titleCase } from "../lib/format";

/**
 * Resource types down the side, zones across the top. A cell's strength is its gap
 * as a share of the largest gap, so the eye goes to the worst shortage first.
 */
export function Heatmap({ cells }: { cells: GridCell[] }) {
  const zones = [...new Set(cells.map((cell) => cell.zone))].sort();
  const types = [...new Set(cells.map((cell) => cell.resource_type))].sort();
  const lookup = new Map(cells.map((cell) => [`${cell.zone}|${cell.resource_type}`, cell]));
  const maxGap = Math.max(1, ...cells.map((cell) => cell.gap));

  return (
    <div className="overflow-x-auto">
      <table className="heat">
        <caption className="sr-only">Units still needed and available, by zone and resource type.</caption>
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
                const state = !cell ? "empty" : cell.gap > 0 ? "short" : cell.have > 0 ? "covered" : "empty";
                const shown = !cell
                  ? "-"
                  : cell.gap > 0
                    ? `${formatNumber(cell.gap)} short`
                    : cell.have > 0
                      ? "covered"
                      : "-";
                const spoken = !cell
                  ? `${titleCase(type)} in ${zone}: nothing recorded.`
                  : `${titleCase(type)} in ${zone}: ${formatNumber(cell.need)} needed, ${formatNumber(cell.have)} available, ${formatNumber(cell.gap)} short.`;
                const style = { "--heat": (cell ? cell.gap / maxGap : 0).toFixed(3) } as CSSProperties;
                return (
                  <td key={zone} data-intro="cell" data-state={state} style={style} className="heat-cell">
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
