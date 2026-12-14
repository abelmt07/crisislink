import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { Link } from "react-router-dom";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { ArrowRight, X } from "@phosphor-icons/react";
import { formatDateTime, formatItemName, formatNumber, titleCase } from "../lib/format";
import type { Match, QueueItem } from "../lib/types";
import { EmptyState, UrgencyPill } from "./ui";

const clamp = (value: number, min: number, max: number) =>
  Math.min(max, Math.max(min, value));

function statusText(item: QueueItem): string {
  if (item.unmet_qty === undefined) return "Open";
  return item.unmet_qty < item.quantity ? "Partly allocated" : "Unallocated";
}

function RequestedCell({ item }: { item: QueueItem }) {
  const total = item.quantity;
  const hasSplit = item.unmet_qty !== undefined && total > 0;
  const unmet = hasSplit ? clamp(item.unmet_qty ?? 0, 0, total) : 0;
  const allocated = total - unmet;
  const allocatedPct = hasSplit && total > 0 ? (allocated / total) * 100 : 0;

  return (
    <div className="ml-auto flex w-24 flex-col items-end gap-1.5">
      <span className="font-mono text-xs tabular-nums text-fg">
        {formatNumber(total)}
      </span>
      {hasSplit && (
        <div
          role="img"
          aria-label={`${formatNumber(allocated)} allocated, ${formatNumber(unmet)} unallocated`}
          className="flex h-2 w-full overflow-hidden rounded-[3px] bg-raised"
        >
          <div
            className="h-full bg-low transition-[width] duration-500"
            style={{ width: `${allocatedPct}%` }}
          />
          <div
            className="pattern-hatch-unallocated h-full transition-[width] duration-500"
            style={{ width: `${100 - allocatedPct}%` }}
          />
        </div>
      )}
    </div>
  );
}

export function QueueTable({
  rows,
  matches = [],
}: {
  rows: QueueItem[];
  matches?: Match[];
}) {
  const [selectedItem, setSelectedItem] = useState<QueueItem | null>(null);

  return (
    <section
      aria-labelledby="queue-heading"
      className="min-w-0 space-y-4 rounded-2xl border border-line bg-panel p-5"
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2
            id="queue-heading"
            className="font-display text-base font-semibold tracking-tight text-fg"
          >
            Allocation queue
          </h2>
          <p className="mt-0.5 text-xs text-fg-faint">Urgency priority</p>
        </div>

        <div className="flex flex-wrap items-center gap-4 text-xs text-fg-faint">
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2.5 w-3.5 rounded-[2px] bg-low" />
            Allocated
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="pattern-hatch-unallocated h-2.5 w-3.5 rounded-[2px] border border-sand/40" />
            Unallocated
          </span>
          <Link
            to="/matches"
            className="inline-flex items-center gap-1 font-medium text-accent no-underline transition-colors hover:text-accent-hover whitespace-nowrap"
          >
            All matches
            <ArrowRight size={13} aria-hidden="true" />
          </Link>
        </div>
      </div>

      {rows.length === 0 ? (
        <EmptyState
          title="No requests require allocation"
          body="No open requests are awaiting further allocation."
        />
      ) : (
        <div className="overflow-x-auto rounded-xl border border-line bg-raised/25">
          <table className="w-full min-w-[600px] border-collapse text-left text-sm">
            <caption className="sr-only">
              Requests still short of allocation, most urgent first.
            </caption>
            <thead className="border-b border-line bg-raised/70 text-xs text-fg-faint">
              <tr>
                <th scope="col" className="px-4 py-2.5 font-medium">
                  Urgency
                </th>
                <th scope="col" className="px-4 py-2.5 font-medium">
                  Resource
                </th>
                <th scope="col" className="px-4 py-2.5 text-right font-medium">
                  Requested
                </th>
                <th scope="col" className="px-4 py-2.5 text-right font-medium">
                  Short
                </th>
                <th scope="col" className="px-4 py-2.5 font-medium">
                  Zone
                </th>
                <th scope="col" className="px-4 py-2.5 font-medium">
                  Status
                </th>
                <th scope="col" className="px-4 py-2.5 text-right font-medium">
                  <span className="sr-only">Action</span>
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {rows.map((item) => {
                const status = statusText(item);
                const isPartial = status === "Partly allocated";
                const isSelected = selectedItem?.request_id === item.request_id;

                return (
                  <tr
                    key={item.request_id}
                    onClick={() => setSelectedItem(item)}
                    tabIndex={0}
                    onKeyDown={(event) => {
                      if (event.key === "Enter" || event.key === " ") {
                        event.preventDefault();
                        setSelectedItem(item);
                      }
                    }}
                    className={`cursor-pointer transition-colors focus-visible:bg-raised/75 focus-visible:outline-none ${
                      isSelected ? "bg-raised/80" : "hover:bg-raised/65"
                    }`}
                  >
                    <td className="px-4 py-2.5 align-middle">
                      <UrgencyPill level={item.urgency} />
                    </td>
                    <td className="px-4 py-2.5 align-middle">
                      <p className="font-medium text-fg">
                        {formatItemName(item.resource_name)}
                      </p>
                      <p className="text-xs text-fg-faint">{item.org_name}</p>
                    </td>
                    <td className="px-4 py-2.5 text-right align-middle">
                      <RequestedCell item={item} />
                    </td>
                    <td className="px-4 py-2.5 text-right align-middle font-mono text-xs font-semibold tabular-nums text-sand">
                      {item.unmet_qty === undefined
                        ? "–"
                        : formatNumber(item.unmet_qty)}
                    </td>
                    <td className="px-4 py-2.5 align-middle text-xs text-fg-soft whitespace-nowrap">
                      {item.zone}
                    </td>
                    <td className="px-4 py-2.5 align-middle">
                      <span
                        className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-[11px] whitespace-nowrap ${
                          isPartial
                            ? "border-accent-line bg-accent-soft text-accent"
                            : "border-line-strong bg-raised text-fg-soft"
                        }`}
                      >
                        {status}
                      </span>
                    </td>
                    <td
                      className="px-4 py-2.5 text-right align-middle"
                      onClick={(event) => event.stopPropagation()}
                    >
                      <button
                        type="button"
                        onClick={() => setSelectedItem(item)}
                        className="inline-flex min-h-9 items-center gap-1 rounded-full px-2.5 text-xs font-semibold text-accent transition-colors hover:bg-accent-soft hover:text-accent-hover whitespace-nowrap"
                      >
                        Review
                        <ArrowRight size={13} aria-hidden="true" />
                        <span className="sr-only">
                          {" "}
                          {formatItemName(item.resource_name)} details
                        </span>
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      <QueueDetailDrawer
        item={selectedItem}
        matches={matches}
        onClose={() => setSelectedItem(null)}
      />
    </section>
  );
}

function QueueDetailDrawer({
  item,
  matches,
  onClose,
}: {
  item: QueueItem | null;
  matches: Match[];
  onClose: () => void;
}) {
  const reduceMotion = useReducedMotion();

  useEffect(() => {
    if (!item) return;
    const onKey = (event: globalThis.KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [item, onClose]);

  if (typeof document === "undefined") return null;

  const relatedMatches = item
    ? matches.filter((m) => m.request_id === item.request_id)
    : [];

  const total = item?.quantity ?? 0;
  const unmet = item ? clamp(item.unmet_qty ?? total, 0, total) : 0;
  const allocated = Math.max(0, total - unmet);
  const allocatedPct = total > 0 ? Math.round((allocated / total) * 100) : 0;
  const status = item ? statusText(item) : "";

  return createPortal(
    <AnimatePresence>
      {item && (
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
            aria-label={`Request #${item.request_id} details`}
            initial={reduceMotion ? false : { x: "100%" }}
            animate={{ x: 0 }}
            exit={reduceMotion ? undefined : { x: "100%" }}
            transition={{
              duration: reduceMotion ? 0 : 0.24,
              ease: [0.22, 1, 0.36, 1],
            }}
            className="fixed inset-y-0 right-0 z-50 flex w-full max-w-md flex-col border-l border-line-strong bg-panel shadow-2xl"
          >
            <div className="flex items-center justify-between border-b border-line px-6 py-4">
              <div className="flex items-center gap-2.5">
                <span className="font-mono text-sm font-semibold text-fg">
                  #{String(item.request_id).padStart(4, "0")}
                </span>
                <UrgencyPill level={item.urgency} />
                <span
                  className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-[11px] ${
                    status === "Partly allocated"
                      ? "border-accent-line bg-accent-soft text-accent"
                      : "border-line-strong bg-raised text-fg-soft"
                  }`}
                >
                  {status}
                </span>
              </div>
              <button
                type="button"
                onClick={onClose}
                aria-label="Close drawer"
                className="inline-flex h-8 w-8 items-center justify-center rounded-full border border-line-strong bg-raised text-fg-soft transition-colors hover:text-fg"
              >
                <X size={15} />
              </button>
            </div>

            <div className="flex-1 space-y-6 overflow-y-auto p-6">
              <div>
                <p className="text-xs text-fg-faint">Requested resource</p>
                <h2 className="mt-1 font-display text-xl font-semibold text-fg">
                  {formatItemName(item.resource_name)}
                </h2>
                <p className="mt-1 text-xs text-fg-soft">
                  {item.org_name} · {item.zone}
                </p>
              </div>

              {/* Allocation Summary Strip */}
              <div className="space-y-3 border-y border-line py-4">
                <div className="grid grid-cols-3 gap-3">
                  <div>
                    <p className="text-[11px] text-fg-faint">Requested</p>
                    <p className="mt-1 font-mono text-lg font-semibold tabular-nums text-fg">
                      {formatNumber(total)}
                    </p>
                  </div>
                  <div>
                    <p className="text-[11px] text-fg-faint">Allocated</p>
                    <p className="mt-1 font-mono text-lg font-semibold tabular-nums text-low">
                      {formatNumber(allocated)}
                    </p>
                  </div>
                  <div>
                    <p className="text-[11px] text-fg-faint">Unallocated</p>
                    <p className="mt-1 font-mono text-lg font-semibold tabular-nums text-sand">
                      {formatNumber(unmet)}
                    </p>
                  </div>
                </div>

                <div>
                  <div className="mb-1.5 flex items-center justify-between text-xs text-fg-faint">
                    <span>Coverage progress</span>
                    <span className="font-mono tabular-nums text-fg-soft">
                      {allocatedPct}% allocated
                    </span>
                  </div>
                  <div className="flex h-2.5 w-full overflow-hidden rounded-full bg-raised">
                    <div
                      className="h-full bg-low transition-[width] duration-500"
                      style={{ width: `${allocatedPct}%` }}
                    />
                    <div
                      className="pattern-hatch-unallocated h-full transition-[width] duration-500"
                      style={{ width: `${100 - allocatedPct}%` }}
                    />
                  </div>
                </div>
              </div>

              {/* Request Metadata */}
              <dl className="divide-y divide-line">
                <div className="flex items-center justify-between gap-4 py-2.5 text-sm">
                  <dt className="text-xs text-fg-faint">Organisation</dt>
                  <dd className="text-right font-medium text-fg">
                    {item.org_name}
                  </dd>
                </div>
                <div className="flex items-center justify-between gap-4 py-2.5 text-sm">
                  <dt className="text-xs text-fg-faint">Zone</dt>
                  <dd className="font-mono text-xs text-fg-soft">{item.zone}</dd>
                </div>
                <div className="flex items-center justify-between gap-4 py-2.5 text-sm">
                  <dt className="text-xs text-fg-faint">Logged</dt>
                  <dd className="font-mono text-xs text-fg-soft">
                    {formatDateTime(item.created_at)}
                  </dd>
                </div>
              </dl>

              {/* Linked Matches */}
              <div className="space-y-2.5">
                <div className="flex items-center justify-between">
                  <h3 className="text-xs font-semibold text-fg-soft">
                    Linked supply matches
                  </h3>
                  <span className="font-mono text-xs tabular-nums text-fg-faint">
                    {relatedMatches.length}
                  </span>
                </div>

                {relatedMatches.length === 0 ? (
                  <p className="rounded-xl border border-dashed border-line-strong px-4 py-4 text-xs text-fg-faint">
                    No active supply matches linked to this request yet. Run auto-match on the Matches board to pair available stock.
                  </p>
                ) : (
                  <ul className="divide-y divide-line rounded-xl border border-line bg-raised/40">
                    {relatedMatches.map((m) => (
                      <li
                        key={m.match_id}
                        className="flex items-center justify-between gap-3 px-3.5 py-2.5 text-xs"
                      >
                        <div className="min-w-0">
                          <p className="truncate font-medium text-fg">
                            #{String(m.match_id).padStart(4, "0")} · {m.supplying_org}
                          </p>
                          <p className="mt-0.5 text-fg-faint">
                            {m.supply_zone} → {m.request_zone} · {titleCase(m.match_status)}
                          </p>
                        </div>
                        <span className="shrink-0 font-mono font-semibold tabular-nums text-low">
                          {formatNumber(m.matched_qty)}
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </div>

            <div className="flex items-center justify-between gap-3 border-t border-line bg-raised/50 px-6 py-4">
              <button
                type="button"
                onClick={onClose}
                className="inline-flex h-9 items-center justify-center rounded-xl border border-line-strong bg-panel px-4 text-xs font-medium text-fg-soft transition-colors hover:text-fg"
              >
                Close
              </button>
              <Link
                to="/matches"
                onClick={onClose}
                className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-accent px-4 text-xs font-semibold text-canvas no-underline transition-colors hover:bg-accent-hover"
              >
                Open on Matches board
                <ArrowRight size={13} aria-hidden="true" />
              </Link>
            </div>
          </motion.aside>
        </>
      )}
    </AnimatePresence>,
    document.body,
  );
}
