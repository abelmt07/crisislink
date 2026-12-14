import { useState } from "react";
import { Link } from "react-router-dom";
import {
  MagnifyingGlass,
  CheckCircle,
  Package,
  WarningCircle,
  Warning,
} from "@phosphor-icons/react";
import { formatItemName, formatNumber, titleCase } from "../lib/format";
import type { GridCell, QueueItem, ZoneSituation } from "../lib/types";
import { buttonClasses, EmptyState, UrgencyPill } from "./ui";

type Props = {
  zones: ZoneSituation[];
  grid: GridCell[];
  queue?: QueueItem[];
};

type ZoneRow = {
  name: string;
  openRequests: number | undefined;
  critical: number | undefined;
  breadth: number | undefined;
  cells: Map<string, GridCell>;
  shortTypes: string[];
  openQueue: QueueItem[];
};

type Model = {
  zones: ZoneRow[];
  types: string[];
};

const numberOrUndefined = (value: unknown): number | undefined => {
  if (value === null || value === undefined || value === "") return undefined;
  const number = Number(value);
  return Number.isFinite(number) ? number : undefined;
};

const toNumber = (value: unknown): number => {
  const num = Number(value);
  return Number.isFinite(num) ? num : 0;
};

const normalizeZoneKey = (value: string): string => value.trim().toLowerCase();
const normalizeTypeKey = (value: string): string => value.trim().toUpperCase();

const naturalOrder = (a: string, b: string) =>
  a.localeCompare(b, undefined, { numeric: true });

function inferResourceType(resourceName: string, explicitType?: unknown): string {
  if (typeof explicitType === "string" && explicitType.trim()) {
    return normalizeTypeKey(explicitType);
  }
  const lower = resourceName.toLowerCase();
  if (lower.includes("water") || lower.includes("jerrycan") || lower.includes("hydration")) {
    return "WATER";
  }
  if (
    lower.includes("medical") ||
    lower.includes("trauma") ||
    lower.includes("surgical") ||
    lower.includes("insulin") ||
    lower.includes("first aid") ||
    lower.includes("kit")
  ) {
    return "MEDICAL";
  }
  if (lower.includes("generator") || lower.includes("power") || lower.includes("solar") || lower.includes("battery")) {
    return "POWER";
  }
  if (lower.includes("blanket") || lower.includes("tarp") || lower.includes("tent") || lower.includes("shelter")) {
    return "SHELTER";
  }
  if (lower.includes("hygiene") || lower.includes("sanit")) {
    return "HYGIENE";
  }
  if (lower.includes("comm") || lower.includes("radio") || lower.includes("satellite")) {
    return "COMMS";
  }
  if (lower.includes("food") || lower.includes("ration") || lower.includes("meal") || lower.includes("rice")) {
    return "FOOD";
  }
  return "OTHER";
}

function compareZones(a: ZoneRow, b: ZoneRow): number {
  if (a.critical !== b.critical) {
    if (a.critical === undefined) return 1;
    if (b.critical === undefined) return -1;
    return b.critical - a.critical;
  }

  if (a.breadth !== b.breadth) {
    if (a.breadth === undefined) return 1;
    if (b.breadth === undefined) return -1;
    return b.breadth - a.breadth;
  }

  if (a.openRequests !== b.openRequests) {
    if (a.openRequests === undefined) return 1;
    if (b.openRequests === undefined) return -1;
    return b.openRequests - a.openRequests;
  }

  return naturalOrder(a.name, b.name);
}

function buildModel(
  situations: ZoneSituation[],
  grid: GridCell[],
  queue: QueueItem[] = [],
): Model {
  const displayZoneNames = new Map<string, string>();
  const situationByZone = new Map<string, ZoneSituation>();

  for (const zone of situations) {
    const key = normalizeZoneKey(zone.zone);
    if (!key) continue;
    if (!displayZoneNames.has(key)) displayZoneNames.set(key, zone.zone.trim());
    situationByZone.set(key, zone);
  }

  const queueByZone = new Map<string, QueueItem[]>();
  for (const item of queue) {
    const key = normalizeZoneKey(item.zone);
    if (!key) continue;
    if (!displayZoneNames.has(key)) displayZoneNames.set(key, item.zone.trim());
    const list = queueByZone.get(key) ?? [];
    list.push(item);
    queueByZone.set(key, list);
  }

  const typeSet = new Set<string>();
  const cellsByZone = new Map<string, Map<string, GridCell>>();

  for (const rawCell of grid) {
    const cellRecord = rawCell as GridCell & Record<string, unknown>;
    const rawZone = String(rawCell.zone ?? cellRecord.zone_name ?? "").trim();
    const rawType = String(rawCell.resource_type ?? cellRecord.category ?? "").trim();
    if (!rawZone || !rawType) continue;

    const zoneKey = normalizeZoneKey(rawZone);
    const typeKey = normalizeTypeKey(rawType);

    if (!displayZoneNames.has(zoneKey)) displayZoneNames.set(zoneKey, rawZone);
    typeSet.add(typeKey);

    const need = Math.max(0, toNumber(rawCell.need ?? cellRecord.needed ?? cellRecord.requested));
    const have = Math.max(0, toNumber(rawCell.have ?? cellRecord.available ?? cellRecord.stock));
    const rawGap = Math.max(0, toNumber(rawCell.gap ?? cellRecord.shortage ?? cellRecord.shortfall));
    const gap = rawGap > 0 ? rawGap : Math.max(0, need - have);

    // Ignore empty zero-need, zero-stock cross-join placeholders so they stay under "No record"
    if (need === 0 && have === 0 && gap === 0) continue;

    const zoneCells = cellsByZone.get(zoneKey) ?? new Map<string, GridCell>();
    const existing = zoneCells.get(typeKey);
    if (existing) {
      const mergedNeed = existing.need + need;
      const mergedHave = existing.have + have;
      const mergedGap = Math.max(existing.gap + gap, Math.max(0, mergedNeed - mergedHave));
      zoneCells.set(typeKey, {
        zone: displayZoneNames.get(zoneKey) ?? rawZone,
        resource_type: typeKey,
        need: mergedNeed,
        have: mergedHave,
        gap: mergedGap,
      });
    } else {
      zoneCells.set(typeKey, {
        zone: displayZoneNames.get(zoneKey) ?? rawZone,
        resource_type: typeKey,
        need,
        have,
        gap,
      });
    }
    cellsByZone.set(zoneKey, zoneCells);
  }

  // Reconcile zones where open queue requests exist but grid reported 0 total need
  for (const [zoneKey, zoneQueue] of queueByZone.entries()) {
    const zoneCells = cellsByZone.get(zoneKey) ?? new Map<string, GridCell>();
    const gridNeedSum = [...zoneCells.values()].reduce((acc, cell) => acc + cell.need, 0);

    if (gridNeedSum === 0 && zoneQueue.length > 0) {
      const zoneName = displayZoneNames.get(zoneKey) ?? zoneQueue[0].zone;
      for (const item of zoneQueue) {
        const itemRecord = item as QueueItem & { resource_type?: unknown };
        const typeKey = inferResourceType(item.resource_name, itemRecord.resource_type);
        typeSet.add(typeKey);

        const reqQty = Math.max(0, toNumber(item.quantity));
        const unmet = Math.max(
          0,
          item.unmet_qty !== undefined ? toNumber(item.unmet_qty) : reqQty,
        );
        const allocated = Math.max(0, reqQty - unmet);

        const existing = zoneCells.get(typeKey);
        if (existing) {
          const nextNeed = existing.need + reqQty;
          const nextHave = existing.have + allocated;
          const nextGap = Math.max(existing.gap + unmet, Math.max(0, nextNeed - nextHave));
          zoneCells.set(typeKey, {
            zone: zoneName,
            resource_type: typeKey,
            need: nextNeed,
            have: nextHave,
            gap: nextGap,
          });
        } else {
          zoneCells.set(typeKey, {
            zone: zoneName,
            resource_type: typeKey,
            need: reqQty,
            have: allocated,
            gap: unmet,
          });
        }
      }
      cellsByZone.set(zoneKey, zoneCells);
    }
  }

  const types = [...typeSet].sort(naturalOrder);

  const rows = [...displayZoneNames.entries()].map(([zoneKey, name]): ZoneRow => {
    const cells = cellsByZone.get(zoneKey) ?? new Map<string, GridCell>();
    const recordedCells = [...cells.values()];
    const shortTypes = recordedCells
      .filter((cell) => cell.gap > 0)
      .map((cell) => cell.resource_type);

    const situation = situationByZone.get(zoneKey);
    const openQueue = queueByZone.get(zoneKey) ?? [];
    const sitOpen = numberOrUndefined(situation?.open_requests);
    const sitCritical = numberOrUndefined(situation?.critical_requests);

    return {
      name,
      openRequests: sitOpen ?? (openQueue.length > 0 ? openQueue.length : undefined),
      critical:
        sitCritical ??
        (openQueue.length > 0
          ? openQueue.filter((item) => item.urgency === "CRITICAL").length
          : undefined),
      breadth: recordedCells.length > 0 ? shortTypes.length : undefined,
      cells,
      shortTypes,
      openQueue,
    };
  });

  return {
    zones: rows.sort(compareZones),
    types,
  };
}

function Metric({
  label,
  value,
  tone = "normal",
}: {
  label: string;
  value: number | undefined;
  tone?: "normal" | "critical" | "warning";
}) {
  const valueTone =
    tone === "critical" && value !== undefined && value > 0
      ? "text-critical"
      : tone === "warning" && value !== undefined && value > 0
        ? "text-sand"
        : "text-fg";

  return (
    <div className="min-w-0 text-right">
      <p className="text-[11px] leading-tight text-fg-faint">{label}</p>
      <p className={`mt-1 font-mono text-base font-semibold leading-none tabular-nums ${valueTone}`}>
        {value === undefined ? "—" : formatNumber(value)}
      </p>
    </div>
  );
}

function ZoneTile({
  zone,
  rank,
  selected,
  onSelect,
}: {
  zone: ZoneRow;
  rank: number;
  selected: boolean;
  onSelect: () => void;
}) {
  const hasCritical = (zone.critical ?? 0) > 0;
  const hasGaps = (zone.breadth ?? 0) > 0;

  const badgeTone = hasCritical
    ? "border-critical-line bg-critical-soft text-critical"
    : hasGaps
      ? "border-high-line/60 bg-high-soft text-sand"
      : zone.breadth === undefined
        ? "border-line text-fg-muted"
        : "border-low-line bg-low-soft text-low";

  const statusLabel = hasCritical
    ? "Critical"
    : hasGaps
      ? `${zone.breadth} short`
      : zone.breadth === undefined
        ? "Unrecorded"
        : "Covered";

  return (
    <li className="min-w-0">
      <button
        type="button"
        aria-pressed={selected}
        aria-label={`${zone.name}. ${statusLabel}. ${selected ? "Selected." : "Select zone."}`}
        onClick={onSelect}
        className={`group flex w-full items-center justify-between gap-3 rounded-xl border px-3.5 py-3 text-left transition-colors duration-200 ${
          selected
            ? "border-accent bg-raised shadow-[0_0_0_1px_var(--color-accent-line)]"
            : hasCritical
              ? "border-critical-line/55 bg-panel hover:border-critical-line hover:bg-raised/75"
              : "border-line bg-panel hover:border-line-strong hover:bg-raised/75"
        }`}
      >
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2">
            <span className="font-mono text-[11px] tabular-nums text-fg-muted">
              {String(rank).padStart(2, "0")}
            </span>
            <span
              className={`inline-flex items-center rounded-full border px-2 py-0.5 font-mono text-[10px] leading-none whitespace-nowrap ${badgeTone}`}
            >
              {statusLabel}
            </span>
          </div>

          <div className="mt-1.5 truncate text-sm font-semibold text-fg">
            {zone.name}
          </div>
        </div>

        <div className="grid shrink-0 grid-cols-3 gap-3.5">
          <Metric label="Crit" value={zone.critical} tone="critical" />
          <Metric label="Open" value={zone.openRequests} />
          <Metric label="Gaps" value={zone.breadth} tone="warning" />
        </div>
      </button>
    </li>
  );
}

function ZoneDetail({ zone, types }: { zone: ZoneRow; types: string[] }) {
  const critical = zone.critical ?? 0;
  const hasGaps = (zone.breadth ?? 0) > 0;

  const recordedCells = types
    .map((type) => {
      const cell = zone.cells.get(type);
      return cell ? { type, cell } : null;
    })
    .filter((entry): entry is { type: string; cell: GridCell } => entry !== null)
    .sort((a, b) => {
      if (b.cell.gap !== a.cell.gap) return b.cell.gap - a.cell.gap;
      return b.cell.need - a.cell.need;
    });

  const unrecordedTypes = types.filter((type) => !zone.cells.has(type));

  return (
    <div className="flex h-full flex-col justify-between overflow-hidden rounded-xl border border-line bg-raised/35">
      <div className="border-b border-line px-4 py-3.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="min-w-0">
            <p className="text-[11px] font-medium text-fg-faint">
              Selected zone
            </p>
            <h3
              id="regional-detail-heading"
              className="mt-0.5 truncate font-display text-lg font-semibold tracking-tight text-fg"
            >
              {zone.name}
            </h3>
          </div>

          {critical > 0 ? (
            <span className="inline-flex shrink-0 items-center gap-1.5 rounded-full border border-critical-line bg-critical-soft px-2.5 py-1 text-xs font-medium text-critical whitespace-nowrap">
              <WarningCircle size={13} weight="fill" aria-hidden="true" />
              Critical
            </span>
          ) : hasGaps ? (
            <span className="inline-flex shrink-0 items-center gap-1.5 rounded-full border border-high-line bg-high-soft px-2.5 py-1 text-xs font-medium text-sand whitespace-nowrap">
              <Warning size={13} weight="fill" aria-hidden="true" />
              Local gaps
            </span>
          ) : zone.breadth === undefined ? (
            <span className="inline-flex shrink-0 items-center gap-1.5 rounded-full border border-line-strong bg-raised px-2.5 py-1 text-xs text-fg-faint whitespace-nowrap">
              <Package size={13} aria-hidden="true" />
              Unrecorded
            </span>
          ) : (
            <span className="inline-flex shrink-0 items-center gap-1.5 rounded-full border border-low-line bg-low-soft px-2.5 py-1 text-xs font-medium text-low whitespace-nowrap">
              <CheckCircle size={13} weight="fill" aria-hidden="true" />
              Covered
            </span>
          )}
        </div>

        <div className="mt-3 grid grid-cols-3 divide-x divide-line rounded-lg border border-line bg-panel/80">
          <div className="px-3 py-2">
            <p className="text-[11px] text-fg-faint">Critical</p>
            <p
              className={`mt-0.5 font-mono text-lg font-semibold tabular-nums ${
                critical > 0 ? "text-critical" : "text-fg"
              }`}
            >
              {zone.critical === undefined ? "—" : formatNumber(zone.critical)}
            </p>
          </div>
          <div className="px-3 py-2">
            <p className="text-[11px] text-fg-faint">Open</p>
            <p className="mt-0.5 font-mono text-lg font-semibold tabular-nums text-fg">
              {zone.openRequests === undefined
                ? "—"
                : formatNumber(zone.openRequests)}
            </p>
          </div>
          <div className="px-3 py-2">
            <p className="text-[11px] text-fg-faint">Short types</p>
            <p
              className={`mt-0.5 font-mono text-lg font-semibold tabular-nums ${
                hasGaps ? "text-sand" : "text-low"
              }`}
            >
              {zone.breadth === undefined ? "—" : formatNumber(zone.breadth)}
            </p>
          </div>
        </div>
      </div>

      <div className="flex-1 px-4 py-3.5">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <h4 className="text-xs font-semibold text-fg-soft">
            Resource stock vs demand
          </h4>
          <div className="flex items-center gap-3 text-[11px] text-fg-faint">
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2 w-2 rounded-[2px] bg-fg-muted" />
              Need
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2 w-2 rounded-[2px] bg-low" />
              Available
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="pattern-hatch-unallocated h-2 w-2.5 rounded-[2px] border border-sand/40" />
              Gap
            </span>
          </div>
        </div>

        {recordedCells.length === 0 ? (
          zone.openQueue.length > 0 ? (
            <ul className="divide-y divide-line rounded-lg border border-line bg-panel/70">
              {zone.openQueue.slice(0, 4).map((item) => (
                <li
                  key={item.request_id}
                  className="flex items-center justify-between gap-3 px-3 py-2.5 text-xs"
                >
                  <div className="flex min-w-0 items-center gap-2">
                    <UrgencyPill level={item.urgency} />
                    <span className="truncate font-medium text-fg">
                      {formatItemName(item.resource_name)}
                    </span>
                  </div>
                  <span className="shrink-0 font-mono tabular-nums text-sand">
                    {formatNumber(item.unmet_qty ?? item.quantity)} short
                  </span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="rounded-lg border border-dashed border-line-strong px-4 py-5 text-sm text-fg-soft">
              {(zone.openRequests ?? 0) > 0
                ? `${formatNumber(zone.openRequests ?? 0)} open requests awaiting category stock telemetry.`
                : "No recorded stock or demand in this zone."}
            </p>
          )
        ) : (
          <div className="divide-y divide-line">
            {recordedCells.map(({ type, cell }) => {
              const short = cell.gap > 0;
              const stockOnly = cell.need === 0 && cell.have > 0;
              const scale = Math.max(cell.need, cell.have, 1);
              const needWidth = Math.min(
                100,
                (Math.max(0, cell.need) / scale) * 100,
              );
              const availableWidth = Math.min(
                100,
                (Math.max(0, cell.have) / scale) * 100,
              );

              return (
                <div key={type} className="py-2.5 first:pt-0.5 last:pb-1">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-fg">
                      {titleCase(type)}
                    </span>

                    <div className="flex items-center gap-2.5">
                      <span className="font-mono text-[11px] tabular-nums text-fg-faint">
                        {formatNumber(cell.have)} / {formatNumber(cell.need)}
                      </span>
                      <span
                        className={`inline-flex items-center rounded-full border px-2 py-0.5 font-mono text-[10px] font-medium tabular-nums ${
                          short
                            ? "border-high-line bg-high-soft text-sand"
                            : stockOnly
                              ? "border-line-strong bg-panel text-fg-soft"
                              : "border-low-line bg-low-soft text-low"
                        }`}
                      >
                        {short
                          ? `-${formatNumber(cell.gap)}`
                          : stockOnly
                            ? "In stock"
                            : "Covered"}
                      </span>
                    </div>
                  </div>

                  <div className="mt-2 space-y-1.5">
                    <div
                      role="meter"
                      aria-label={`${titleCase(type)} need`}
                      aria-valuemin={0}
                      aria-valuemax={scale}
                      aria-valuenow={Math.max(0, cell.need)}
                      className="h-1.5 overflow-hidden rounded-full bg-panel"
                    >
                      <div
                        className="h-full rounded-full bg-fg-muted/80 transition-[width] duration-500"
                        style={{ width: `${needWidth}%` }}
                      />
                    </div>

                    <div
                      role="meter"
                      aria-label={`${titleCase(type)} available stock`}
                      aria-valuemin={0}
                      aria-valuemax={scale}
                      aria-valuenow={Math.max(0, cell.have)}
                      className="flex h-2 overflow-hidden rounded-full bg-panel"
                    >
                      <div
                        className={`h-full rounded-l-full transition-[width] duration-500 ${
                          short ? "bg-sand" : "bg-low"
                        }`}
                        style={{ width: `${availableWidth}%` }}
                      />
                      {short && needWidth > availableWidth && (
                        <div
                          className="pattern-hatch-unallocated h-full rounded-r-full"
                          style={{ width: `${needWidth - availableWidth}%` }}
                        />
                      )}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {unrecordedTypes.length > 0 && (
          <div className="mt-3 flex flex-wrap items-center gap-1.5 border-t border-line pt-3">
            <span className="text-[11px] text-fg-muted">No record:</span>
            {unrecordedTypes.map((type) => (
              <span
                key={type}
                className="rounded-full border border-line bg-panel/80 px-2 py-0.5 text-[11px] text-fg-faint"
              >
                {titleCase(type)}
              </span>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

export function RegionalSituation({ zones, grid, queue = [] }: Props) {
  const [selectedName, setSelectedName] = useState<string | null>(null);
  const [search, setSearch] = useState("");

  const model = buildModel(zones, grid, queue);

  const visibleZones = model.zones.filter((zone) =>
    zone.name.toLocaleLowerCase().includes(search.trim().toLocaleLowerCase()),
  );

  // Default strictly to the most critical / highest-gap zone when nothing is picked
  const priorityZone =
    visibleZones.find(
      (zone) => (zone.critical ?? 0) > 0 || (zone.breadth ?? 0) > 0,
    ) ?? visibleZones[0];

  const selected =
    visibleZones.find((zone) => zone.name === selectedName) ?? priorityZone;

  if (model.zones.length === 0) {
    return (
      <section
        aria-labelledby="regional-heading"
        className="space-y-4 rounded-2xl border border-line bg-panel p-5"
      >
        <h2
          id="regional-heading"
          className="font-display text-base font-semibold tracking-tight text-fg"
        >
          Regional operations
        </h2>
        <EmptyState
          title="No regional data yet"
          body="Zones appear when requests or supplies are recorded."
          action={
            <Link to="/log" className={buttonClasses("secondary")}>
              Add data
            </Link>
          }
        />
      </section>
    );
  }

  return (
    <section
      aria-labelledby="regional-heading"
      className="flex h-full flex-col gap-4 rounded-2xl border border-line bg-panel p-5"
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2
            id="regional-heading"
            className="font-display text-base font-semibold tracking-tight text-fg"
          >
            Regional operations
          </h2>
          <p className="mt-0.5 text-xs text-fg-faint">
            {formatNumber(model.zones.length)}{" "}
            {model.zones.length === 1 ? "zone" : "zones"} reporting
          </p>
        </div>

        <div className="relative w-full sm:w-52">
          <MagnifyingGlass
            size={15}
            aria-hidden="true"
            className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-fg-faint"
          />
          <input
            type="search"
            aria-label="Search zones"
            placeholder="Filter zones..."
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            className="h-9 w-full rounded-full border border-line bg-raised pl-8.5 pr-3 text-xs text-fg outline-none placeholder:text-fg-faint focus:border-accent/70"
          />
        </div>
      </div>

      <div className="grid flex-1 gap-4 lg:grid-cols-[minmax(0,0.86fr)_minmax(0,1.14fr)] lg:items-stretch">
        <div className="flex min-w-0 flex-col gap-2">
          <ul className="flex max-h-[360px] flex-col gap-2 overflow-y-auto pr-0.5">
            {visibleZones.map((zone) => (
              <ZoneTile
                key={zone.name}
                zone={zone}
                rank={model.zones.indexOf(zone) + 1}
                selected={zone.name === selected?.name}
                onSelect={() => setSelectedName(zone.name)}
              />
            ))}
          </ul>

          {visibleZones.length === 0 && (
            <div className="rounded-xl border border-dashed border-line-strong px-4 py-8 text-center">
              <p className="text-sm font-medium text-fg">No matching zones</p>
            </div>
          )}
        </div>

        <div className="min-w-0">
          {selected ? (
            <ZoneDetail zone={selected} types={model.types} />
          ) : (
            <div className="flex h-full min-h-56 items-center justify-center rounded-xl border border-dashed border-line-strong bg-raised/30 px-5 text-center">
              <p className="text-sm text-fg-soft">
                Select a zone to inspect resource gaps.
              </p>
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
