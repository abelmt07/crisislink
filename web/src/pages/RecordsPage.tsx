import { useState } from "react";
import type { KeyboardEvent, ReactNode } from "react";
import { useQuery } from "@tanstack/react-query";
import { get } from "../lib/api";
import { formatDateTime, formatNumber, titleCase } from "../lib/format";
import type { AuditEvent } from "../lib/types";
import { describeEvent } from "../components/ActivityList";
import { EmptyState, ErrorState, Skeleton, UrgencyPill } from "../components/ui";

type TableKey = "requests" | "supplies" | "matches" | "organizations";
type TabKey = TableKey | "audit";
type TableResponse = { total: number; rows: Record<string, unknown>[] };

const TABS: { key: TabKey; label: string; blurb: string }[] = [
  { key: "requests", label: "Requests", blurb: "Everything asked for, with urgency and status." },
  { key: "supplies", label: "Supplies", blurb: "Everything offered, with what is left." },
  { key: "matches", label: "Matches", blurb: "Every pairing, with its score and status." },
  { key: "organizations", label: "Organisations", blurb: "Everyone registered to request or supply." },
  { key: "audit", label: "Activity", blurb: "What changed, when, and by whom." },
];

const LIMITS = [50, 200, 1000];

export default function RecordsPage() {
  const [tab, setTab] = useState<TabKey>("requests");
  const [limit, setLimit] = useState(50);
  const current = TABS.find((item) => item.key === tab) ?? TABS[0];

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
    <div className="space-y-8">
      <header className="space-y-3">
        <p className="text-base text-fg-soft">{current.blurb}</p>
        <h1 className="font-display text-3xl leading-none font-semibold tracking-display">Records</h1>
      </header>

      <div className="space-y-4">
        <div
          role="tablist"
          aria-label="Which records to show"
          onKeyDown={onKeyDown}
          className="flex flex-wrap gap-2 border-b border-line"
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
              className={`-mb-px min-h-11 border-b-2 px-4 text-base font-medium transition-colors duration-200 ${
                tab === item.key ? "border-accent text-fg" : "border-transparent text-fg-soft hover:text-fg"
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>
      </div>

      <div role="tabpanel" id="records-panel" aria-labelledby={`records-tab-${tab}`}>
        {tab === "audit" ? (
          <AuditLog />
        ) : (
          <RecordsTable table={tab} limit={limit} onLimitChange={setLimit} />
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
  const query = useQuery({
    queryKey: ["table", table, limit],
    queryFn: () => get<TableResponse>(`/api/tables/${table}?limit=${limit}`),
  });

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <p className="text-sm text-fg-faint">
          {query.data ? `Showing ${formatNumber(query.data.rows.length)} of ${formatNumber(query.data.total)}` : " "}
        </p>
        <label className="flex items-center gap-3 text-sm text-fg-soft">
          Rows
          <select
            value={limit}
            onChange={(event) => onLimitChange(Number(event.target.value))}
            className="h-11 rounded-md border border-line-strong bg-raised px-3 text-base text-fg focus:border-accent focus:outline-none"
          >
            {LIMITS.map((value) => (
              <option key={value} value={value}>
                {value}
              </option>
            ))}
          </select>
        </label>
      </div>

      {query.isPending && <Skeleton className="h-96" />}

      {query.isError && (
        <ErrorState
          message={query.error instanceof Error ? query.error.message : "The records could not be loaded."}
          onRetry={() => void query.refetch()}
        />
      )}

      {query.data && query.data.rows.length === 0 && (
        <EmptyState title="Nothing recorded yet" body="Records appear here as soon as they are logged." />
      )}

      {query.data && query.data.rows.length > 0 && <Grid rows={query.data.rows} />}
    </div>
  );
}

function Grid({ rows }: { rows: Record<string, unknown>[] }) {
  const columns = Object.keys(rows[0]);
  return (
    <div className="overflow-x-auto rounded-md border border-line">
      <table className="w-full min-w-[640px] border-collapse text-left text-sm">
        <caption className="sr-only">Records</caption>
        <thead className="sticky top-0 bg-panel">
          <tr>
            {columns.map((column) => (
              <th
                key={column}
                scope="col"
                className={`border-b border-line-strong px-4 py-3 font-medium text-fg-soft whitespace-nowrap ${
                  isNumericColumn(rows, column) ? "text-right" : ""
                }`}
              >
                {headingFor(column)}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row, index) => (
            <tr key={index} className="border-b border-line last:border-b-0 hover:bg-raised">
              {columns.map((column) => (
                <td
                  key={column}
                  className={`px-4 py-3 align-middle ${isNumericColumn(rows, column) ? "text-right" : ""}`}
                >
                  {renderCell(row[column], column)}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function headingFor(column: string): string {
  const words = column.replace(/_/g, " ");
  return words.charAt(0).toUpperCase() + words.slice(1);
}

function isNumericColumn(rows: Record<string, unknown>[], column: string): boolean {
  if (column.endsWith("_id")) return false;
  const sample = rows.find((row) => row[column] !== null && row[column] !== undefined)?.[column];
  return typeof sample === "number";
}

const ISO_TIME = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/;

function renderCell(value: unknown, column: string): ReactNode {
  if (value === null || value === undefined || value === "") {
    return <span className="text-fg-faint">none</span>;
  }
  if (column === "urgency" && typeof value === "string") {
    return <UrgencyPill level={value} />;
  }
  if (typeof value === "boolean") {
    return <span className="text-fg-soft">{value ? "Yes" : "No"}</span>;
  }
  if (typeof value === "number") {
    if (column.endsWith("_id")) return <span className="font-mono text-fg-soft">{value}</span>;
    return <span className="font-mono text-fg">{formatNumber(value)}</span>;
  }
  if (typeof value === "string" && ISO_TIME.test(value)) {
    return (
      <time dateTime={value} className="font-mono text-sm text-fg-soft">
        {formatDateTime(value)}
      </time>
    );
  }
  if (column.endsWith("status") && typeof value === "string") {
    return <span className="text-fg-soft">{titleCase(value)}</span>;
  }
  return <span className="text-fg">{String(value)}</span>;
}

const ENTITY_FILTERS = [
  { value: "ALL", label: "Everything" },
  { value: "REQUEST", label: "Requests" },
  { value: "SUPPLY", label: "Supplies" },
  { value: "MATCH", label: "Matches" },
  { value: "ORG", label: "Organisations" },
];

function AuditLog() {
  const [filter, setFilter] = useState("ALL");
  const events = useQuery({
    queryKey: ["audit", 200],
    queryFn: () => get<AuditEvent[]>("/api/audit?limit=200"),
    refetchInterval: 15_000,
  });

  const visible = (events.data ?? []).filter((event) => filter === "ALL" || event.entity_type === filter);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <p className="text-sm text-fg-faint">
          {events.data ? `${formatNumber(visible.length)} of ${formatNumber(events.data.length)} changes` : " "}
        </p>
        <label className="flex items-center gap-3 text-sm text-fg-soft">
          Show
          <select
            value={filter}
            onChange={(event) => setFilter(event.target.value)}
            className="h-11 rounded-md border border-line-strong bg-raised px-3 text-base text-fg focus:border-accent focus:outline-none"
          >
            {ENTITY_FILTERS.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </select>
        </label>
      </div>

      {events.isPending && <Skeleton className="h-96" />}

      {events.isError && (
        <ErrorState
          message={events.error instanceof Error ? events.error.message : "The activity could not be loaded."}
          onRetry={() => void events.refetch()}
        />
      )}

      {events.data && visible.length === 0 && (
        <EmptyState title="No changes here yet" body="Changes appear as soon as someone logs or moves a record." />
      )}

      {visible.length > 0 && (
        <ol className="divide-y divide-line">
          {visible.map((event) => (
            <li key={event.event_id} className="grid grid-cols-[180px_minmax(0,1fr)] gap-x-6 py-4">
              <time dateTime={event.timestamp} className="font-mono text-sm text-fg-faint">
                {formatDateTime(event.timestamp)}
              </time>
              <div className="min-w-0 space-y-1">
                <p className="text-base text-fg">{describeEvent(event)}</p>
                {describeDetail(event) && <p className="text-sm text-fg-soft">{describeDetail(event)}</p>}
                <p className="text-sm text-fg-faint">
                  {event.actor_name}, {event.zone}
                </p>
              </div>
            </li>
          ))}
        </ol>
      )}
    </div>
  );
}

/** A one-line summary of what the change carried, drawn from the audit details. */
function describeDetail(event: AuditEvent): string | null {
  const details = event.details ?? {};
  const from = details.from;
  const to = details.to;

  if (event.entity_type === "MATCH" && typeof from === "string" && typeof to === "string") {
    const parts = [`${titleCase(from)} to ${titleCase(to)}`];
    const received = details.received_qty;
    const shortfall = details.shortfall_qty;
    if (typeof received === "number") parts.push(`${formatNumber(received)} units received`);
    if (typeof shortfall === "number" && shortfall > 0) parts.push(`${formatNumber(shortfall)} units short`);
    return parts.join(", ");
  }

  if (event.entity_type === "REQUEST" || event.entity_type === "SUPPLY") {
    const name = details.resource_name;
    const quantity = details.quantity;
    const urgency = details.urgency;
    const parts: string[] = [];
    if (typeof name === "string") parts.push(name);
    if (typeof quantity === "number") parts.push(`${formatNumber(quantity)} units`);
    if (typeof urgency === "string") parts.push(`${titleCase(urgency)} urgency`);
    return parts.length > 0 ? parts.join(", ") : null;
  }

  if (event.entity_type === "ORG" && typeof details.org_type === "string") {
    return `${titleCase(details.org_type)} organisation`;
  }

  return null;
}
