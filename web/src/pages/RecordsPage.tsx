import { useEffect, useMemo, useState } from "react";
import type { KeyboardEvent, ReactNode } from "react";
import { createPortal } from "react-dom";
import { useQuery } from "@tanstack/react-query";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { ArrowRight, MagnifyingGlass, X } from "@phosphor-icons/react";
import { get } from "../lib/api";
import { formatDateTime, formatNumber, titleCase } from "../lib/format";
import type { AuditEvent } from "../lib/types";
import { describeEvent } from "../components/ActivityList";
import { EmptyState, ErrorState, Skeleton, UrgencyPill } from "../components/ui";

type TableKey = "requests" | "supplies" | "matches" | "organizations";
type TabKey = TableKey | "audit";
type TableResponse = { total: number; rows: Record<string, unknown>[] };

type FilterField = {
  field: string;
  label: string;
  allLabel: string;
};

const TABS: { key: TabKey; label: string }[] = [
  { key: "requests", label: "Requests" },
  { key: "supplies", label: "Supplies" },
  { key: "matches", label: "Matches" },
  { key: "organizations", label: "Organisations" },
  { key: "audit", label: "Activity" },
];

const LIMITS = [50, 200, 1000];

const FILTERS: Record<TableKey, FilterField[]> = {
  requests: [
    { field: "urgency", label: "Urgency", allLabel: "All urgencies" },
    { field: "status", label: "Status", allLabel: "All statuses" },
    { field: "resource_type", label: "Type", allLabel: "All types" },
    { field: "zone", label: "Zone", allLabel: "All zones" },
  ],
  supplies: [
    { field: "status", label: "Status", allLabel: "All statuses" },
    { field: "resource_type", label: "Type", allLabel: "All types" },
    { field: "zone", label: "Zone", allLabel: "All zones" },
  ],
  matches: [
    { field: "match_status", label: "Status", allLabel: "All statuses" },
    { field: "urgency", label: "Urgency", allLabel: "All urgencies" },
    { field: "request_zone", label: "Request zone", allLabel: "All request zones" },
    { field: "supply_zone", label: "Supply zone", allLabel: "All supply zones" },
  ],
  organizations: [{ field: "zone", label: "Zone", allLabel: "All zones" }],
};

const ENTITY_FILTERS = [
  { value: "ALL", label: "All" },
  { value: "REQUEST", label: "Requests" },
  { value: "SUPPLY", label: "Supplies" },
  { value: "MATCH", label: "Matches" },
  { value: "ORG", label: "Organisations" },
];

export default function RecordsPage() {
  const [tab, setTab] = useState<TabKey>("requests");
  const [limit, setLimit] = useState(50);

  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    const index = TABS.findIndex((item) => item.key === tab);
    const step = event.key === "ArrowRight" ? 1 : event.key === "ArrowLeft" ? -1 : 0;
    if (step === 0) return;

    event.preventDefault();
    const next = TABS[(index + step + TABS.length) % TABS.length];
    setTab(next.key);
    document.getElementById(`records-tab-${next.key}`)?.focus();
  };

  return (
    <div className="space-y-6">
      <header className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-3">
          <h1 className="font-display text-2xl font-semibold tracking-tight text-fg sm:text-3xl">
            Records
          </h1>
          <span className="inline-flex items-center rounded-full border border-line bg-panel px-3 py-1 text-xs text-fg-faint">
            Operational register
          </span>
        </div>

        {/* Segmented Category Tabs */}
        <div
          role="tablist"
          aria-label="Which records to show"
          onKeyDown={onKeyDown}
          className="inline-flex flex-wrap items-center gap-1 rounded-full border border-line bg-panel p-1"
        >
          {TABS.map((item) => (
            <button
              key={item.key}
              id={`records-tab-${item.key}`}
              type="button"
              role="tab"
              aria-selected={tab === item.key}
              aria-controls="records-panel"
              tabIndex={tab === item.key ? 0 : -1}
              onClick={() => setTab(item.key)}
              className={`rounded-full border px-3.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                tab === item.key
                  ? "border-line-strong bg-raised text-fg"
                  : "border-transparent text-fg-soft hover:text-fg"
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>
      </header>

      <div role="tabpanel" id="records-panel" aria-labelledby={`records-tab-${tab}`}>
        {tab === "audit" ? (
          <AuditLog />
        ) : (
          <RecordsTable
            key={tab}
            table={tab}
            limit={limit}
            onLimitChange={setLimit}
          />
        )}
      </div>
    </div>
  );
}

function RecordsTable({
  table,
  limit,
  onLimitChange,
}: {
  table: TableKey;
  limit: number;
  onLimitChange: (value: number) => void;
}) {
  const [search, setSearch] = useState("");
  const [filters, setFilters] = useState<Record<string, string>>({});
  const [inspectedRow, setInspectedRow] = useState<Record<string, unknown> | null>(null);

  const query = useQuery({
    queryKey: ["table", table, limit],
    queryFn: () => get<TableResponse>(`/api/tables/${table}?limit=${limit}`),
  });

  const rows = query.data?.rows ?? [];
  const filterFields = FILTERS[table];

  const filteredRows = useMemo(() => {
    const term = search.trim().toLowerCase();
    const idTerm = term.replace(/^#/, "").replace(/^0+(?=\d)/, "");

    return rows.filter((row) => {
      const matchesSearch =
        !term ||
        Object.entries(row).some(([key, value]) => {
          if (value === null || value === undefined) return false;

          const raw = String(value).toLowerCase();
          if (raw.includes(term)) return true;

          if (key.endsWith("_id")) {
            const id = String(value);
            const padded = id.padStart(4, "0");
            return (
              padded.includes(idTerm) ||
              id.includes(idTerm) ||
              `#${padded}`.toLowerCase().includes(term)
            );
          }

          return false;
        });

      if (!matchesSearch) return false;

      return filterFields.every(({ field }) => {
        const selected = filters[field];
        return !selected || String(row[field] ?? "") === selected;
      });
    });
  }, [rows, search, filters, filterFields]);

  const activeFilterCount = Object.values(filters).filter(Boolean).length;
  const hasFilters = search.trim().length > 0 || activeFilterCount > 0;

  const clearFilters = () => {
    setSearch("");
    setFilters({});
  };

  return (
    <div className="space-y-4">
      {/* Unified Search & Compact Filter Bar */}
      <section className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-line bg-panel p-3">
        <div className="relative min-w-[220px] flex-1">
          <MagnifyingGlass
            size={15}
            aria-hidden="true"
            className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-fg-faint"
          />
          <input
            type="search"
            aria-label={`Search ${table}`}
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder={`Search ${table}...`}
            className="h-9 w-full rounded-full border border-line bg-raised/80 pl-9 pr-4 text-xs text-fg placeholder:text-fg-faint focus:border-accent/70 focus:outline-none"
          />
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {filterFields.map(({ field, allLabel }) => {
            const values = [
              ...new Set(
                rows
                  .map((row) => row[field])
                  .filter(
                    (value): value is string | number =>
                      typeof value === "string" || typeof value === "number",
                  )
                  .map(String),
              ),
            ].sort((a, b) => a.localeCompare(b));

            if (values.length === 0) return null;

            const active = Boolean(filters[field]);

            return (
              <select
                key={field}
                aria-label={allLabel}
                value={filters[field] ?? ""}
                onChange={(event) =>
                  setFilters((current) => ({
                    ...current,
                    [field]: event.target.value,
                  }))
                }
                className={`h-9 rounded-full border px-3 text-xs focus:border-accent/70 focus:outline-none ${
                  active
                    ? "border-accent-line bg-accent-soft text-fg"
                    : "border-line bg-raised/80 text-fg-soft"
                }`}
              >
                <option value="">{allLabel}</option>
                {values.map((value) => (
                  <option key={value} value={value}>
                    {titleCase(value)}
                  </option>
                ))}
              </select>
            );
          })}

          <span
            aria-hidden="true"
            className="hidden h-5 w-px bg-line sm:mx-1 sm:block"
          />

          <div
            role="group"
            aria-label="Row limit"
            className="inline-flex h-9 items-center gap-1 rounded-full border border-line bg-canvas/90 p-1"
          >
            <span className="pl-2 pr-1 text-[11px] font-medium text-fg-muted">
              Rows
            </span>
            {LIMITS.map((value) => {
              const active = limit === value;
              return (
                <button
                  key={value}
                  type="button"
                  aria-pressed={active}
                  onClick={() => onLimitChange(value)}
                  className={`inline-flex h-7 items-center rounded-full border px-3 font-mono text-xs tabular-nums transition-colors ${
                    active
                      ? "border-accent-line bg-accent-soft font-semibold text-accent"
                      : "border-transparent text-fg-faint hover:bg-raised/60 hover:text-fg-soft"
                  }`}
                >
                  {formatNumber(value)}
                </button>
              );
            })}
          </div>

          {hasFilters && (
            <button
              type="button"
              onClick={clearFilters}
              className="px-2.5 text-xs font-medium text-accent hover:text-accent-hover"
            >
              Reset
            </button>
          )}
        </div>
      </section>

      <div className="flex flex-wrap items-center justify-between gap-3 px-1 text-xs text-fg-faint">
        <div aria-live="polite">
          {query.data && (
            <>
              <span className="font-mono text-fg">
                {formatNumber(filteredRows.length)}
              </span>{" "}
              shown · {formatNumber(query.data.total)} total
            </>
          )}
        </div>
        <span>Click any row to inspect</span>
      </div>

      {query.isPending && <Skeleton className="h-96 rounded-2xl" />}

      {query.isError && (
        <ErrorState
          message={
            query.error instanceof Error
              ? query.error.message
              : "The records could not be loaded."
          }
          onRetry={() => void query.refetch()}
        />
      )}

      {query.data && rows.length === 0 && (
        <EmptyState
          title="Nothing recorded yet"
          body="Records appear here once logged."
        />
      )}

      {query.data && rows.length > 0 && filteredRows.length === 0 && (
        <EmptyState
          title="No matching records"
          body="Try adjusting your search or filter selections."
          action={
            <button
              type="button"
              onClick={clearFilters}
              className="text-sm font-medium text-accent hover:text-accent-hover"
            >
              Clear filters
            </button>
          }
        />
      )}

      {query.data && filteredRows.length > 0 && (
        <Grid
          rows={filteredRows}
          table={table}
          selectedRow={inspectedRow}
          onSelectRow={(row) => setInspectedRow(row)}
        />
      )}

      <RecordDrawer
        title={titleCase(table)}
        record={inspectedRow}
        onClose={() => setInspectedRow(null)}
      />
    </div>
  );
}

function Grid({
  rows,
  table,
  selectedRow,
  onSelectRow,
}: {
  rows: Record<string, unknown>[];
  table: TableKey;
  selectedRow: Record<string, unknown> | null;
  onSelectRow: (row: Record<string, unknown>) => void;
}) {
  const columns = Object.keys(rows[0]);
  const idColumn = columns.find((column) => column.endsWith("_id")) ?? "";

  return (
    <div className="max-h-[68vh] overflow-auto overscroll-contain rounded-2xl border border-line bg-panel">
      <table className="w-full min-w-[760px] border-collapse text-left text-sm">
        <caption className="sr-only">{table} records</caption>
        <thead className="sticky top-0 z-10 border-b border-line bg-raised text-xs font-medium text-fg-faint">
          <tr>
            {columns.map((column) => (
              <th
                key={column}
                scope="col"
                className={`whitespace-nowrap px-4 py-3 ${
                  isNumericColumn(rows, column) ? "text-right" : ""
                }`}
              >
                {headingFor(column)}
              </th>
            ))}
            <th scope="col" className="w-10 px-3 py-3">
              <span className="sr-only">Inspect</span>
            </th>
          </tr>
        </thead>

        <tbody className="divide-y divide-line">
          {rows.map((row, index) => {
            const selected =
              selectedRow !== null &&
              (idColumn
                ? selectedRow[idColumn] === row[idColumn]
                : selectedRow === row);

            return (
              <tr
                key={String((idColumn ? row[idColumn] : undefined) ?? index)}
                onClick={() => onSelectRow(row)}
                tabIndex={0}
                onKeyDown={(event) => {
                  if (event.key === "Enter" || event.key === " ") {
                    event.preventDefault();
                    onSelectRow(row);
                  }
                }}
                className={`group cursor-pointer transition-colors focus-visible:bg-raised/75 focus-visible:outline-none ${
                  selected ? "bg-raised/85" : "hover:bg-raised/65"
                }`}
              >
                {columns.map((column) => (
                  <td
                    key={column}
                    className={`whitespace-nowrap px-4 py-3 align-middle ${
                      isNumericColumn(rows, column) ? "text-right" : ""
                    }`}
                  >
                    {renderCell(row[column], column)}
                  </td>
                ))}
                <td className="px-3 py-3 text-right align-middle">
                  <ArrowRight
                    size={13}
                    aria-hidden="true"
                    className={`inline transition-opacity ${
                      selected
                        ? "text-accent opacity-100"
                        : "text-fg-faint opacity-0 group-hover:opacity-100"
                    }`}
                  />
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

function headingFor(column: string): string {
  const labels: Record<string, string> = {
    request_id: "Request ID",
    supply_id: "Supply ID",
    match_id: "Match ID",
    org_id: "Org ID",
    org_name: "Organisation",
    resource_name: "Resource",
    resource_type: "Type",
    matched_qty: "Matched",
    match_score: "Score",
    match_status: "Status",
    requested_item: "Requested",
    supplied_item: "Supplied",
    requesting_org: "Requesting org",
    supplying_org: "Supplying org",
    request_zone: "Request zone",
    supply_zone: "Supply zone",
    created_at: "Created",
    updated_at: "Updated",
    matched_at: "Matched",
  };

  if (labels[column]) return labels[column];

  const words = column.replace(/_/g, " ");
  return words.charAt(0).toUpperCase() + words.slice(1);
}

function isNumericColumn(rows: Record<string, unknown>[], column: string): boolean {
  if (column.endsWith("_id")) return false;
  const sample = rows.find(
    (row) => row[column] !== null && row[column] !== undefined,
  )?.[column];
  return typeof sample === "number";
}

const ISO_TIME = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/;

function renderCell(value: unknown, column: string): ReactNode {
  if (value === null || value === undefined || value === "") {
    return <span className="text-fg-faint">—</span>;
  }

  if (column === "urgency" && typeof value === "string") {
    return <UrgencyPill level={value} />;
  }

  if (typeof value === "boolean") {
    return <span className="text-fg-soft">{value ? "Yes" : "No"}</span>;
  }

  if (typeof value === "number") {
    if (column.endsWith("_id")) {
      return (
        <span className="font-mono text-xs tabular-nums text-fg-soft">
          #{String(value).padStart(4, "0")}
        </span>
      );
    }

    if (column === "match_score") {
      return (
        <span className="font-mono tabular-nums text-fg">
          {value.toFixed(1)}%
        </span>
      );
    }

    return (
      <span className="font-mono tabular-nums text-fg">
        {formatNumber(value)}
      </span>
    );
  }

  if (typeof value === "string" && ISO_TIME.test(value)) {
    return (
      <time dateTime={value} className="font-mono text-xs text-fg-soft">
        {formatDateTime(value)}
      </time>
    );
  }

  if (
    (column.endsWith("status") ||
      column === "status" ||
      column === "resource_type") &&
    typeof value === "string"
  ) {
    return (
      <span className="inline-flex rounded-full border border-line bg-raised px-2.5 py-0.5 text-xs font-medium text-fg-soft">
        {titleCase(value)}
      </span>
    );
  }

  return <span className="text-fg">{String(value)}</span>;
}

function AuditLog() {
  const [filter, setFilter] = useState("ALL");
  const [inspectedEvent, setInspectedEvent] = useState<AuditEvent | null>(null);

  const events = useQuery({
    queryKey: ["audit", 200],
    queryFn: () => get<AuditEvent[]>("/api/audit?limit=200"),
    refetchInterval: 15_000,
  });

  const visible = (events.data ?? []).filter(
    (event) => filter === "ALL" || event.entity_type === filter,
  );

  return (
    <div className="space-y-4">
      <section className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-line bg-panel p-3">
        <div
          role="group"
          aria-label="Entity filter"
          className="inline-flex flex-wrap items-center gap-1 rounded-full border border-line bg-canvas/80 p-1"
        >
          {ENTITY_FILTERS.map((option) => (
            <button
              key={option.value}
              type="button"
              onClick={() => setFilter(option.value)}
              className={`rounded-full border px-3 py-1 text-xs font-medium transition-colors whitespace-nowrap ${
                filter === option.value
                  ? "border-line-strong bg-raised text-fg"
                  : "border-transparent text-fg-faint hover:text-fg-soft"
              }`}
            >
              {option.label}
            </button>
          ))}
        </div>

        <div className="px-2 font-mono text-xs tabular-nums text-fg-faint" aria-live="polite">
          {events.data
            ? `${formatNumber(visible.length)} / ${formatNumber(events.data.length)} events`
            : ""}
        </div>
      </section>

      {events.isPending && <Skeleton className="h-96 rounded-2xl" />}

      {events.isError && (
        <ErrorState
          message={
            events.error instanceof Error
              ? events.error.message
              : "The activity could not be loaded."
          }
          onRetry={() => void events.refetch()}
        />
      )}

      {events.data && visible.length === 0 && (
        <EmptyState
          title="No activity yet"
          body="Events appear as operations occur."
        />
      )}

      {visible.length > 0 && (
        <ol className="divide-y divide-line overflow-hidden rounded-2xl border border-line bg-panel">
          {visible.map((event) => {
            const selected = inspectedEvent?.event_id === event.event_id;
            return (
              <li
                key={event.event_id}
                onClick={() => setInspectedEvent(event)}
                tabIndex={0}
                onKeyDown={(e) => {
                  if (e.key === "Enter" || e.key === " ") {
                    e.preventDefault();
                    setInspectedEvent(event);
                  }
                }}
                className={`group grid cursor-pointer grid-cols-[minmax(0,1fr)] gap-2 px-5 py-3.5 transition-colors focus-visible:bg-raised/75 focus-visible:outline-none sm:grid-cols-[170px_minmax(0,1fr)_20px] sm:items-center sm:gap-x-6 ${
                  selected ? "bg-raised/85" : "hover:bg-raised/65"
                }`}
              >
                <time
                  dateTime={event.timestamp}
                  className="font-mono text-xs tabular-nums text-fg-faint"
                >
                  {formatDateTime(event.timestamp)}
                </time>

                <div className="min-w-0 space-y-0.5">
                  <p className="text-sm font-medium text-fg">
                    {describeEvent(event)}
                  </p>
                  {describeDetail(event) && (
                    <p className="text-xs text-fg-soft">{describeDetail(event)}</p>
                  )}
                  <p className="text-xs text-fg-faint">
                    {event.actor_name} · {event.zone}
                  </p>
                </div>

                <ArrowRight
                  size={13}
                  aria-hidden="true"
                  className={`hidden justify-self-end transition-opacity sm:block ${
                    selected
                      ? "text-accent opacity-100"
                      : "text-fg-faint opacity-0 group-hover:opacity-100"
                  }`}
                />
              </li>
            );
          })}
        </ol>
      )}

      <RecordDrawer
        title="Activity event"
        record={
          inspectedEvent
            ? {
                event_id: inspectedEvent.event_id,
                entity_type: inspectedEvent.entity_type,
                entity_id: inspectedEvent.entity_id,
                action: inspectedEvent.action,
                actor_name: inspectedEvent.actor_name,
                zone: inspectedEvent.zone,
                timestamp: inspectedEvent.timestamp,
                ...(inspectedEvent.details ?? {}),
              }
            : null
        }
        onClose={() => setInspectedEvent(null)}
      />
    </div>
  );
}

function RecordDrawer({
  title,
  record,
  onClose,
}: {
  title: string;
  record: Record<string, unknown> | null;
  onClose: () => void;
}) {
  const reduceMotion = useReducedMotion();

  useEffect(() => {
    if (!record) return;
    const onKey = (event: globalThis.KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [record, onClose]);

  if (typeof document === "undefined") return null;

  return createPortal(
    <AnimatePresence>
      {record && (
        <>
          <motion.div
            aria-hidden="true"
            initial={reduceMotion ? false : { opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={reduceMotion ? undefined : { opacity: 0 }}
            onClick={onClose}
            className="fixed inset-0 z-40 bg-black/65 backdrop-blur-[2px]"
          />
          <motion.aside
            role="dialog"
            aria-modal="true"
            aria-label={`${title} details`}
            initial={reduceMotion ? false : { x: "100%" }}
            animate={{ x: 0 }}
            exit={reduceMotion ? undefined : { x: "100%" }}
            transition={{ duration: reduceMotion ? 0 : 0.24, ease: [0.22, 1, 0.36, 1] }}
            className="fixed inset-y-0 right-0 z-50 flex w-full max-w-md flex-col border-l border-line-strong bg-panel shadow-2xl"
          >
            <div className="flex items-center justify-between border-b border-line px-6 py-4">
              <h2 className="font-display text-lg font-semibold text-fg">
                {title} record
              </h2>
              <button
                type="button"
                onClick={onClose}
                aria-label="Close drawer"
                className="inline-flex h-8 w-8 items-center justify-center rounded-full border border-line-strong bg-raised text-fg-soft transition-colors hover:text-fg"
              >
                <X size={15} />
              </button>
            </div>

            <dl className="flex-1 divide-y divide-line overflow-y-auto px-6 py-3">
              {Object.entries(record).map(([key, value]) => (
                <div
                  key={key}
                  className="flex items-start justify-between gap-4 py-3"
                >
                  <dt className="text-xs font-medium text-fg-faint">
                    {headingFor(key)}
                  </dt>
                  <dd className="max-w-[62%] text-right text-sm break-words">
                    {renderCell(value, key)}
                  </dd>
                </div>
              ))}
            </dl>

            <div className="flex items-center justify-end border-t border-line bg-raised/50 px-6 py-3.5">
              <button
                type="button"
                onClick={onClose}
                className="inline-flex h-9 items-center justify-center rounded-xl border border-line-strong bg-panel px-4 text-xs font-medium text-fg-soft transition-colors hover:text-fg"
              >
                Close
              </button>
            </div>
          </motion.aside>
        </>
      )}
    </AnimatePresence>,
    document.body,
  );
}

function describeDetail(event: AuditEvent): string | null {
  const details = event.details ?? {};
  const from = details.from;
  const to = details.to;

  if (
    event.entity_type === "MATCH" &&
    typeof from === "string" &&
    typeof to === "string"
  ) {
    const parts = [`${titleCase(from)} → ${titleCase(to)}`];
    const received = details.received_qty;
    const shortfall = details.shortfall_qty;

    if (typeof received === "number") {
      parts.push(`${formatNumber(received)} units received`);
    }

    if (typeof shortfall === "number" && shortfall > 0) {
      parts.push(`${formatNumber(shortfall)} units short`);
    }

    return parts.join(" · ");
  }

  if (event.entity_type === "REQUEST" || event.entity_type === "SUPPLY") {
    const name = details.resource_name;
    const quantity = details.quantity;
    const urgency = details.urgency;
    const parts: string[] = [];

    if (typeof name === "string") parts.push(name);
    if (typeof quantity === "number") parts.push(`${formatNumber(quantity)} units`);
    if (typeof urgency === "string") parts.push(titleCase(urgency));

    return parts.length > 0 ? parts.join(" · ") : null;
  }

  if (event.entity_type === "ORG" && typeof details.org_type === "string") {
    return `${titleCase(details.org_type)} organisation`;
  }

  return null;
}
