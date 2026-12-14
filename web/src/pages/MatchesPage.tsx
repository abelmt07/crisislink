import { useEffect, useLayoutEffect, useRef, useState } from "react";
import type { DragEvent, ReactNode } from "react";
import { createPortal } from "react-dom";
import gsap from "gsap";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import {
  ArrowRight,
  MagnifyingGlass,
  Sparkle,
  X,
} from "@phosphor-icons/react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { get, post } from "../lib/api";
import { formatItemName, formatNumber, titleCase } from "../lib/format";
import type { ActionResult, Match, MatchStatus, QueueItem } from "../lib/types";
import {
  actionForDrop,
  actionsFor,
  COLUMNS,
  TRANSITIONS,
} from "../lib/lifecycle";
import type { Action } from "../lib/lifecycle";
import { Button, EmptyState, ErrorState, Skeleton, UrgencyPill } from "../components/ui";
import MatchCard from "../components/MatchCard";
import ActionSheet from "../components/ActionSheet";

type Notice = { tone: "ok" | "err" | "info"; text: string };
type Pending = { match: Match; mode: "deliver" | "reject" };
type Target = MatchStatus | "REJECTED";
type UrgencyFilter = "ALL" | "CRITICAL" | "HIGH" | "MEDIUM" | "LOW";

const URGENCY_OPTIONS: { value: UrgencyFilter; label: string }[] = [
  { value: "ALL", label: "All" },
  { value: "CRITICAL", label: "Critical" },
  { value: "HIGH", label: "High" },
  { value: "MEDIUM", label: "Medium" },
  { value: "LOW", label: "Low" },
];

const STATUS_BADGE: Record<MatchStatus, string> = {
  PENDING: "pattern-hatch-pending border-line-strong text-fg",
  CONFIRMED: "border-accent-line bg-accent-soft text-accent",
  DISPATCHED: "border-active/40 bg-active/15 text-active",
  COMPLETED: "border-low-line bg-low-soft text-low",
  REJECTED: "pattern-hatch-rejected border-line text-fg-faint",
};

export default function MatchesPage() {
  const queryClient = useQueryClient();
  const [actor, setActor] = useState("Coordinator");
  const [notice, setNotice] = useState<Notice | null>(null);
  const [pending, setPending] = useState<Pending | null>(null);
  const [inspectedId, setInspectedId] = useState<number | null>(null);
  const [dragged, setDragged] = useState<Match | null>(null);
  const [dropTarget, setDropTarget] = useState<Target | null>(null);
  const [revealIds, setRevealIds] = useState<number[]>([]);
  const [search, setSearch] = useState("");
  const [urgencyFilter, setUrgencyFilter] = useState<UrgencyFilter>("ALL");
  const [queueSearch, setQueueSearch] = useState("");
  const [queueUrgency, setQueueUrgency] = useState<UrgencyFilter>("ALL");
  const boardRef = useRef<HTMLDivElement>(null);
  const revealedKey = useRef("");

  const matches = useQuery({
    queryKey: ["matches"],
    queryFn: () => get<Match[]>("/api/matches"),
    refetchInterval: 15_000,
  });

  const queue = useQuery({
    queryKey: ["queue"],
    queryFn: () => get<QueueItem[]>("/api/queue"),
    refetchInterval: 15_000,
  });

  const refreshAll = () => {
    for (const key of ["matches", "queue", "command"]) {
      void queryClient.invalidateQueries({ queryKey: [key] });
    }
  };

  const act = useMutation({
    mutationFn: ({
      match,
      action,
      received,
    }: {
      match: Match;
      action: Action;
      received?: number;
    }) =>
      post<ActionResult>(`/api/matches/${match.match_id}/action`, {
        action,
        actor: actor.trim() || "Coordinator",
        received_qty: received ?? null,
      }),
    onMutate: async ({ match, action }) => {
      await queryClient.cancelQueries({ queryKey: ["matches"] });
      const previous = queryClient.getQueryData<Match[]>(["matches"]);
      const to = TRANSITIONS[action].to;
      queryClient.setQueryData<Match[]>(["matches"], (rows) =>
        rows?.map((row) =>
          row.match_id === match.match_id ? { ...row, match_status: to } : row,
        ),
      );
      return { previous };
    },
    onError: (error, _variables, context) => {
      if (context?.previous) queryClient.setQueryData(["matches"], context.previous);
      setNotice({
        tone: "err",
        text: error instanceof Error ? error.message : "That change could not be saved.",
      });
    },
    onSuccess: (result) => {
      const shortfall =
        result.shortfall_qty > 0
          ? ` ${formatNumber(result.shortfall_qty)} units reopened for re-matching.`
          : "";
      setNotice({
        tone: "ok",
        text: `Match #${result.match_id} moved to ${titleCase(result.to)} (${titleCase(result.request_status)}).${shortfall}`,
      });
    },
    onSettled: refreshAll,
  });

  const autoMatch = useMutation({
    mutationFn: () => post<{ created: number; matches: Match[] }>("/api/auto-match", {}),
    onSuccess: (result) => {
      if (result.created === 0) {
        setRevealIds([]);
        setNotice({
          tone: "info",
          text: "No new matches available for open requests.",
        });
        return;
      }
      setNotice({
        tone: "ok",
        text: `${formatNumber(result.created)} ${result.created === 1 ? "match" : "matches"} created in Pending.`,
      });
      setRevealIds(result.matches.map((match) => match.match_id));
    },
    onError: (error) => {
      setNotice({
        tone: "err",
        text: error instanceof Error ? error.message : "Auto-match could not run.",
      });
    },
    onSettled: refreshAll,
  });

  const rows = matches.data ?? [];
  const inspectedMatch =
    inspectedId !== null
      ? rows.find((m) => m.match_id === inspectedId) ?? null
      : null;

  const normalizedSearch = search.trim().toLowerCase();
  const visibleRows = rows.filter((match) => {
    const matchesUrgency = urgencyFilter === "ALL" || match.urgency === urgencyFilter;
    if (!matchesUrgency) return false;
    if (!normalizedSearch) return true;

    const searchable = [
      String(match.match_id),
      String(match.match_id).padStart(4, "0"),
      match.requested_item,
      match.supplying_org,
      match.requesting_org,
      match.supply_zone,
      match.request_zone,
      match.match_status,
      match.urgency,
    ]
      .join(" ")
      .toLowerCase();

    return searchable.includes(normalizedSearch);
  });

  const byStatus = (status: MatchStatus) =>
    visibleRows.filter((row) => row.match_status === status);
  const rejected = byStatus("REJECTED");
  const inFlight = rows.filter(
    (row) => row.match_status === "CONFIRMED" || row.match_status === "DISPATCHED",
  ).length;
  const waiting = rows.filter((row) => row.match_status === "PENDING").length;

  const queueRows = queue.data ?? [];
  const normalizedQueueSearch = queueSearch.trim().toLowerCase();
  const visibleQueue = queueRows.filter((item) => {
    if (queueUrgency !== "ALL" && item.urgency !== queueUrgency) return false;
    if (!normalizedQueueSearch) return true;

    const searchable = [
      String(item.request_id),
      item.resource_name,
      item.org_name,
      item.zone,
      item.urgency,
    ]
      .join(" ")
      .toLowerCase();

    return searchable.includes(normalizedQueueSearch);
  });
  const queueFiltersActive =
    normalizedQueueSearch.length > 0 || queueUrgency !== "ALL";

  useLayoutEffect(() => {
    if (revealIds.length === 0 || !boardRef.current) return;
    const key = revealIds.join(",");
    const present = rows.filter((row) => revealIds.includes(row.match_id)).length;
    if (present < revealIds.length || revealedKey.current === key) return;
    revealedKey.current = key;

    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const cards = boardRef.current.querySelectorAll<HTMLElement>("[data-new='true']");
    if (!reduce && cards.length > 0) {
      gsap.fromTo(
        cards,
        { opacity: 0, y: 16, scale: 0.97 },
        {
          opacity: 1,
          y: 0,
          scale: 1,
          duration: 0.5,
          stagger: 0.14,
          ease: "power3.out",
          clearProps: "opacity,transform",
        },
      );
    }
    const timer = window.setTimeout(() => setRevealIds([]), cards.length * 140 + 2000);
    return () => window.clearTimeout(timer);
  }, [rows, revealIds]);

  const request = (match: Match, action: Action) => {
    if (action === "deliver" || action === "reject") {
      setPending({ match, mode: action });
      return;
    }
    act.mutate({ match, action });
  };

  const moveTo = (match: Match, target: Target) => {
    const action = actionForDrop(match.match_status, target);
    if (!action) {
      setNotice({
        tone: "err",
        text: `Cannot move ${titleCase(match.match_status)} match to ${titleCase(target)}.`,
      });
      return;
    }
    request(match, action);
  };

  const canDrop = (target: Target) => (event: DragEvent<HTMLElement>) => {
    if (dragged && actionForDrop(dragged.match_status, target)) {
      event.preventDefault();
      setDropTarget(target);
    }
  };

  const dropOn = (target: Target) => (event: DragEvent<HTMLElement>) => {
    event.preventDefault();
    if (dragged) moveTo(dragged, target);
    setDragged(null);
    setDropTarget(null);
  };

  const endDrag = () => {
    setDragged(null);
    setDropTarget(null);
  };

  const revealing = new Set(revealIds);
  const filtersActive = normalizedSearch.length > 0 || urgencyFilter !== "ALL";

  return (
    <div className="space-y-5">
      {/* Compact Header */}
      <header className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-3">
          <h1 className="font-display text-2xl font-semibold tracking-tight text-fg sm:text-3xl">
            Matches
          </h1>
          <span className="inline-flex items-center rounded-full border border-line bg-panel px-3 py-1 font-mono text-xs tabular-nums text-fg-soft whitespace-nowrap">
            {inFlight} in flight · {waiting} pending
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <label className="flex h-9 items-center gap-2 rounded-full border border-line bg-panel px-3.5 text-xs text-fg-faint">
            <span className="whitespace-nowrap">Acting as</span>
            <input
              id="actor"
              aria-label="Acting as"
              value={actor}
              onChange={(event) => setActor(event.target.value)}
              maxLength={60}
              className="w-28 bg-transparent font-medium text-fg focus:outline-none"
            />
          </label>

          <Button
            variant="primary"
            size="sm"
            loading={autoMatch.isPending}
            disabled={act.isPending}
            onClick={() => autoMatch.mutate()}
            icon={<Sparkle size={14} weight="fill" aria-hidden="true" />}
            className="h-9 rounded-full px-4"
          >
            Run auto-match
          </Button>
        </div>
      </header>

      <div role="status" aria-live="polite">
        {notice && (
          <div
            className={`flex items-center justify-between gap-3 rounded-xl border px-4 py-3 text-sm ${
              notice.tone === "ok"
                ? "border-low-line bg-low-soft text-fg"
                : notice.tone === "err"
                  ? "border-critical-line bg-critical-soft text-fg"
                  : "border-line-strong bg-raised text-fg-soft"
            }`}
          >
            <span>{notice.text}</span>
            <button
              type="button"
              onClick={() => setNotice(null)}
              aria-label="Dismiss notice"
              className="text-fg-faint hover:text-fg"
            >
              <X size={15} />
            </button>
          </div>
        )}
      </div>

      {matches.isError && (
        <ErrorState
          message={
            matches.error instanceof Error
              ? matches.error.message
              : "The matches could not be loaded."
          }
          onRetry={() => void matches.refetch()}
        />
      )}

      {/* Board Search & Segmented Urgency Filter Pills */}
      <section
        aria-label="Match search and filters"
        className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-line bg-panel p-3"
      >
        <div className="relative min-w-[220px] flex-1">
          <MagnifyingGlass
            size={15}
            aria-hidden="true"
            className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-fg-faint"
          />
          <input
            id="match-search"
            type="search"
            aria-label="Search all matches"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder="Search ID, item, org or zone..."
            className="h-9 w-full rounded-full border border-line bg-raised/80 pl-9 pr-4 text-xs text-fg placeholder:text-fg-faint focus:border-accent/70 focus:outline-none"
          />
        </div>

        <div
          role="group"
          aria-label="Urgency filter"
          className="flex flex-wrap items-center gap-1 rounded-full border border-line bg-canvas/75 p-1"
        >
          {URGENCY_OPTIONS.map((option) => (
            <button
              key={option.value}
              type="button"
              onClick={() => setUrgencyFilter(option.value)}
              className={`rounded-full border px-3 py-1 text-xs font-medium transition-colors whitespace-nowrap ${
                urgencyFilter === option.value
                  ? "border-line-strong bg-raised text-fg"
                  : "border-transparent text-fg-faint hover:text-fg-soft"
              }`}
            >
              {option.label}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-2.5 px-2 text-xs text-fg-faint">
          <span className="font-mono tabular-nums">
            <span className="text-fg">{visibleRows.length}</span> / {rows.length}
          </span>
          {filtersActive && (
            <button
              type="button"
              onClick={() => {
                setSearch("");
                setUrgencyFilter("ALL");
              }}
              className="font-medium text-accent hover:text-accent-hover"
            >
              Reset
            </button>
          )}
        </div>
      </section>

      {/* 4-Stage Pipeline Board */}
      {matches.isPending ? (
        <div className="grid gap-4 lg:grid-cols-4">
          {[0, 1, 2, 3].map((i) => (
            <Skeleton key={i} className="h-72 rounded-2xl" />
          ))}
        </div>
      ) : (
        <>
          <div ref={boardRef} className="grid items-start gap-3.5 lg:grid-cols-4">
            {COLUMNS.map((column) => {
              const items = byStatus(column.status);
              return (
                <Column
                  key={column.status}
                  status={column.status}
                  title={column.label}
                  detail={column.detail}
                  count={items.length}
                  highlighted={dropTarget === column.status}
                  onDragOver={canDrop(column.status)}
                  onDragLeave={() => setDropTarget(null)}
                  onDrop={dropOn(column.status)}
                >
                  {items.map((match) => (
                    <MatchCard
                      key={match.match_id}
                      match={match}
                      busy={act.isPending}
                      fresh={revealing.has(match.match_id)}
                      selected={inspectedId === match.match_id}
                      onAct={(action) => request(match, action)}
                      onInspect={(selected) => setInspectedId(selected.match_id)}
                      onDragStart={setDragged}
                      onDragEnd={endDrag}
                    />
                  ))}
                  {items.length === 0 && (
                    <p className="rounded-xl border border-dashed border-line px-3 py-6 text-center text-xs text-fg-faint">
                      {filtersActive ? "No matches match filter" : "Empty stage"}
                    </p>
                  )}
                </Column>
              );
            })}
          </div>

          <details
            className={`overflow-hidden rounded-2xl border transition-colors ${
              dropTarget === "REJECTED"
                ? "border-accent-line bg-accent-soft"
                : "border-line bg-panel/70"
            }`}
            onDragOver={canDrop("REJECTED")}
            onDragLeave={() => setDropTarget(null)}
            onDrop={dropOn("REJECTED")}
          >
            <summary className="flex cursor-pointer items-center justify-between gap-3 px-5 py-3.5 text-sm font-medium text-fg-soft hover:text-fg">
              <span className="flex items-center gap-2.5">
                <span className="pattern-hatch-rejected h-3 w-3 rounded-[3px]" />
                Rejected ({rejected.length})
              </span>
              <span className="text-xs text-fg-faint">
                Drop match here to reject
              </span>
            </summary>
            <div className="grid max-h-96 gap-3 overflow-y-auto border-t border-line p-4 sm:grid-cols-2 lg:grid-cols-4">
              {rejected.length === 0 && (
                <p className="text-sm text-fg-faint">No rejected matches.</p>
              )}
              {rejected.map((match) => (
                <MatchCard
                  key={match.match_id}
                  match={match}
                  busy={false}
                  selected={inspectedId === match.match_id}
                  onAct={() => undefined}
                  onInspect={(selected) => setInspectedId(selected.match_id)}
                />
              ))}
            </div>
          </details>
        </>
      )}

      {/* Requests awaiting allocation */}
      <section
        aria-labelledby="queue-heading"
        className="space-y-4 rounded-2xl border border-line bg-panel p-5"
      >
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2
              id="queue-heading"
              className="font-display text-base font-semibold tracking-tight text-fg"
            >
              Requests awaiting allocation
            </h2>
            <p className="mt-0.5 text-xs text-fg-faint">
              Ordered by urgency and age
            </p>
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
            {queue.data && (
              <span className="font-mono tabular-nums">
                <span className="text-fg">{visibleQueue.length}</span> /{" "}
                {queueRows.length}
              </span>
            )}
          </div>
        </div>

        {queue.isError && (
          <ErrorState
            message="The open requests could not be loaded."
            onRetry={() => void queue.refetch()}
          />
        )}

        {queue.isPending && <Skeleton className="h-48 rounded-xl" />}

        {queue.data && queueRows.length === 0 && (
          <EmptyState
            title="Nothing awaiting allocation"
            body="Every open request is currently matched."
          />
        )}

        {queue.data && queueRows.length > 0 && (
          <div className="overflow-hidden rounded-xl border border-line bg-raised/25">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line px-4 py-3">
              <div className="relative min-w-[200px] flex-1">
                <MagnifyingGlass
                  size={15}
                  aria-hidden="true"
                  className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-fg-faint"
                />
                <input
                  id="queue-search"
                  type="search"
                  aria-label="Search open requests"
                  value={queueSearch}
                  onChange={(event) => setQueueSearch(event.target.value)}
                  placeholder="Search ID, resource, org or zone..."
                  className="h-9 w-full rounded-full border border-line bg-panel pl-9 pr-3 text-xs text-fg placeholder:text-fg-faint focus:border-accent/70 focus:outline-none"
                />
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <select
                  id="queue-urgency"
                  aria-label="Filter queue by urgency"
                  value={queueUrgency}
                  onChange={(event) =>
                    setQueueUrgency(event.target.value as UrgencyFilter)
                  }
                  className="h-9 rounded-full border border-line bg-panel px-3 text-xs text-fg focus:border-accent/70 focus:outline-none"
                >
                  <option value="ALL">All urgencies</option>
                  <option value="CRITICAL">Critical</option>
                  <option value="HIGH">High</option>
                  <option value="MEDIUM">Medium</option>
                  <option value="LOW">Low</option>
                </select>

                {queueFiltersActive && (
                  <button
                    type="button"
                    onClick={() => {
                      setQueueSearch("");
                      setQueueUrgency("ALL");
                    }}
                    className="px-2 text-xs font-medium text-accent hover:text-accent-hover"
                  >
                    Reset
                  </button>
                )}
              </div>
            </div>

            <div className="max-h-[460px] overflow-auto overscroll-contain">
              <table className="w-full min-w-[820px] border-collapse text-left text-sm">
                <thead className="sticky top-0 z-10 border-b border-line bg-raised text-xs font-medium text-fg-faint">
                  <tr>
                    <th scope="col" className="px-4 py-2.5">
                      Request
                    </th>
                    <th scope="col" className="px-4 py-2.5">
                      Organisation
                    </th>
                    <th scope="col" className="px-4 py-2.5">
                      Zone
                    </th>
                    <th scope="col" className="px-4 py-2.5">
                      Urgency
                    </th>
                    <th scope="col" className="px-4 py-2.5 text-right">
                      Requested
                    </th>
                    <th scope="col" className="px-4 py-2.5 text-right">
                      Unallocated
                    </th>
                    <th scope="col" className="px-4 py-2.5">
                      Created
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line">
                  {visibleQueue.map((item) => {
                    const unmet = item.unmet_qty ?? item.quantity;
                    const allocated = Math.max(0, item.quantity - unmet);
                    const pct =
                      item.quantity > 0 ? (allocated / item.quantity) * 100 : 0;

                    return (
                      <tr
                        key={item.request_id}
                        className="transition-colors hover:bg-raised/60"
                      >
                        <td className="px-4 py-3">
                          <p className="font-mono text-[11px] text-fg-faint">
                            #{item.request_id}
                          </p>
                          <p className="mt-0.5 max-w-52 truncate font-medium text-fg">
                            {formatItemName(item.resource_name)}
                          </p>
                        </td>
                        <td className="max-w-52 truncate px-4 py-3 text-xs text-fg-soft">
                          {item.org_name}
                        </td>
                        <td className="whitespace-nowrap px-4 py-3 text-xs text-fg-soft">
                          {item.zone}
                        </td>
                        <td className="px-4 py-3">
                          <UrgencyPill level={item.urgency} />
                        </td>
                        <td className="whitespace-nowrap px-4 py-3 text-right">
                          <div className="ml-auto flex w-24 flex-col items-end gap-1">
                            <span className="font-mono text-xs tabular-nums text-fg-soft">
                              {formatNumber(item.quantity)}
                            </span>
                            <div className="flex h-1.5 w-full overflow-hidden rounded-full bg-panel">
                              <div
                                className="h-full bg-low"
                                style={{ width: `${pct}%` }}
                              />
                              <div
                                className="pattern-hatch-unallocated h-full"
                                style={{ width: `${100 - pct}%` }}
                              />
                            </div>
                          </div>
                        </td>
                        <td className="whitespace-nowrap px-4 py-3 text-right">
                          <span className="font-mono text-xs font-semibold tabular-nums text-sand">
                            {formatNumber(unmet)}
                          </span>
                        </td>
                        <td className="whitespace-nowrap px-4 py-3 font-mono text-xs text-fg-faint">
                          {formatQueueDate(item.created_at)}
                        </td>
                      </tr>
                    );
                  })}

                  {visibleQueue.length === 0 && (
                    <tr>
                      <td colSpan={7} className="px-4 py-10 text-center text-sm text-fg-faint">
                        No requests match these filters.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </section>

      {/* Slide-over Match Detail Drawer */}
      <MatchDetailDrawer
        match={inspectedMatch}
        busy={act.isPending}
        onClose={() => setInspectedId(null)}
        onAct={(action) => {
          if (inspectedMatch) request(inspectedMatch, action);
        }}
      />

      {pending && (
        <ActionSheet
          key={`${pending.mode}-${pending.match.match_id}`}
          match={pending.match}
          mode={pending.mode}
          busy={act.isPending}
          onCancel={() => setPending(null)}
          onConfirm={(receivedQty) => {
            const current = pending;
            setPending(null);
            act.mutate({
              match: current.match,
              action: current.mode,
              received: receivedQty,
            });
          }}
        />
      )}
    </div>
  );
}

function MatchDetailDrawer({
  match,
  busy,
  onClose,
  onAct,
}: {
  match: Match | null;
  busy: boolean;
  onClose: () => void;
  onAct: (action: Action) => void;
}) {
  const reduceMotion = useReducedMotion();

  useEffect(() => {
    if (!match) return;
    const handleKey = (event: globalThis.KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    document.addEventListener("keydown", handleKey);
    return () => document.removeEventListener("keydown", handleKey);
  }, [match, onClose]);

  const actions = match ? actionsFor(match.match_status) : [];

  if (typeof document === "undefined") return null;

  return createPortal(
    <AnimatePresence>
      {match && (
        <>
          <motion.div
            aria-hidden="true"
            initial={reduceMotion ? false : { opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={reduceMotion ? undefined : { opacity: 0 }}
            onClick={onClose}
            className="fixed inset-0 z-40 bg-black/60 backdrop-blur-[2px]"
          />
          <motion.aside
            role="dialog"
            aria-modal="true"
            aria-label={`Match #${match.match_id} details`}
            initial={reduceMotion ? false : { x: "100%" }}
            animate={{ x: 0 }}
            exit={reduceMotion ? undefined : { x: "100%" }}
            transition={{ duration: reduceMotion ? 0 : 0.24, ease: [0.22, 1, 0.36, 1] }}
            className="fixed inset-y-0 right-0 z-50 flex w-full max-w-md flex-col border-l border-line-strong bg-panel shadow-2xl"
          >
            <div className="flex items-center justify-between border-b border-line px-6 py-4">
              <div className="flex items-center gap-2.5">
                <span className="font-mono text-sm font-semibold text-fg">
                  #{String(match.match_id).padStart(4, "0")}
                </span>
                <span
                  className={`inline-flex items-center rounded-full border px-2.5 py-0.5 font-mono text-[11px] ${
                    STATUS_BADGE[match.match_status]
                  }`}
                >
                  {match.match_status}
                </span>
                <UrgencyPill level={match.urgency} />
              </div>
              <button
                type="button"
                onClick={onClose}
                aria-label="Close drawer"
                className="inline-flex h-8 w-8 items-center justify-center rounded-full border border-line bg-raised text-fg-soft transition-colors hover:text-fg"
              >
                <X size={15} />
              </button>
            </div>

            <div className="flex-1 space-y-5 overflow-y-auto p-6">
              <div>
                <p className="text-xs text-fg-faint">Allocated resource</p>
                <h2 className="mt-1 font-display text-xl font-semibold text-fg">
                  {formatItemName(match.requested_item)}
                </h2>
              </div>

              {/* Metrics Grid */}
              <div className="grid grid-cols-3 gap-2.5">
                <div className="rounded-xl border border-line bg-raised/70 p-3">
                  <p className="text-[11px] text-fg-faint">Matched</p>
                  <p className="mt-1 font-mono text-lg font-semibold tabular-nums text-fg">
                    {formatNumber(match.matched_qty)}
                  </p>
                </div>
                <div className="rounded-xl border border-line bg-raised/70 p-3">
                  <p className="text-[11px] text-fg-faint">Requested</p>
                  <p className="mt-1 font-mono text-lg font-semibold tabular-nums text-fg-soft">
                    {formatNumber(match.requested_qty)}
                  </p>
                </div>
                <div className="rounded-xl border border-line bg-raised/70 p-3">
                  <p className="text-[11px] text-fg-faint">Available</p>
                  <p className="mt-1 font-mono text-lg font-semibold tabular-nums text-low">
                    {formatNumber(match.available_qty)}
                  </p>
                </div>
              </div>

              {/* Match Score */}
              <div className="rounded-xl border border-line bg-raised/50 p-4">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-medium text-fg-soft">
                    Compatibility score
                  </span>
                  <span className="font-mono font-semibold tabular-nums text-accent">
                    {match.match_score.toFixed(1)}%
                  </span>
                </div>
                <div className="mt-2 h-2 overflow-hidden rounded-full bg-panel">
                  <div
                    className="h-full rounded-full bg-accent"
                    style={{
                      width: `${Math.min(100, Math.max(0, match.match_score))}%`,
                    }}
                  />
                </div>
              </div>

              {/* Route & Organisations */}
              <div className="space-y-3 rounded-xl border border-line bg-raised/45 p-4">
                <div className="flex items-center justify-between text-xs text-fg-faint">
                  <span>Transfer route</span>
                  <span className="font-mono text-fg-soft">
                    {match.supply_zone} → {match.request_zone}
                  </span>
                </div>

                <div className="grid gap-3 border-t border-line pt-3">
                  <div>
                    <p className="text-[11px] text-fg-faint">
                      Supplying organisation · Supply #{match.supply_id}
                    </p>
                    <p className="mt-0.5 text-sm font-medium text-fg">
                      {match.supplying_org}
                    </p>
                    <p className="text-xs text-fg-soft">
                      {formatItemName(match.supplied_item)} · {match.supply_zone}
                    </p>
                  </div>

                  <div className="flex items-center gap-2 text-fg-muted">
                    <ArrowRight size={14} className="text-accent" />
                    <span className="h-px flex-1 bg-line" />
                  </div>

                  <div>
                    <p className="text-[11px] text-fg-faint">
                      Requesting organisation · Request #{match.request_id}
                    </p>
                    <p className="mt-0.5 text-sm font-medium text-fg">
                      {match.requesting_org}
                    </p>
                    <p className="text-xs text-fg-soft">
                      {formatItemName(match.requested_item)} · {match.request_zone}
                    </p>
                  </div>
                </div>
              </div>
            </div>

            {actions.length > 0 && (
              <div className="flex flex-wrap gap-2.5 border-t border-line bg-raised/50 px-6 py-4">
                {actions.map((action) => (
                  <Button
                    key={action}
                    variant={
                      action === "confirm"
                        ? "primary"
                        : action === "reject"
                          ? "ghost"
                          : "secondary"
                    }
                    disabled={busy}
                    onClick={() => onAct(action)}
                    className="flex-1 rounded-xl"
                  >
                    {TRANSITIONS[action].label}
                  </Button>
                ))}
              </div>
            )}
          </motion.aside>
        </>
      )}
    </AnimatePresence>,
    document.body,
  );
}

function formatQueueDate(value: string): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;

  return new Intl.DateTimeFormat(undefined, {
    day: "2-digit",
    month: "short",
    year: "numeric",
  }).format(date);
}

const COLUMN_DOT: Record<MatchStatus, string> = {
  PENDING: "bg-fg-soft",
  CONFIRMED: "bg-accent",
  DISPATCHED: "bg-active",
  COMPLETED: "bg-low",
  REJECTED: "bg-fg-muted",
};

function Column({
  status,
  title,
  detail,
  count,
  highlighted,
  onDragOver,
  onDragLeave,
  onDrop,
  children,
}: {
  status: MatchStatus;
  title: string;
  detail: string;
  count: number;
  highlighted: boolean;
  onDragOver: (event: DragEvent<HTMLElement>) => void;
  onDragLeave: () => void;
  onDrop: (event: DragEvent<HTMLElement>) => void;
  children: ReactNode;
}) {
  return (
    <section
      aria-label={`${title}, ${count} matches`}
      onDragOver={onDragOver}
      onDragLeave={onDragLeave}
      onDrop={onDrop}
      className={`flex max-h-[66vh] min-w-0 flex-col overflow-hidden rounded-2xl border transition-colors duration-200 ${
        highlighted
          ? "border-accent-line bg-accent-soft"
          : "border-line bg-panel/75"
      }`}
    >
      <div className="sticky top-0 z-10 flex shrink-0 items-center justify-between gap-3 border-b border-line bg-panel px-4 py-3">
        <div className="flex min-w-0 items-center gap-2.5">
          <span
            aria-hidden="true"
            className={`h-2 w-2 shrink-0 rounded-full ${COLUMN_DOT[status]}`}
          />
          <div className="min-w-0">
            <h2 className="text-sm font-semibold text-fg">{title}</h2>
            <p className="truncate text-[11px] text-fg-faint">{detail}</p>
          </div>
        </div>
        <span className="flex h-6 min-w-6 shrink-0 items-center justify-center rounded-full border border-line bg-raised px-2 font-mono text-xs tabular-nums text-fg-soft">
          {count}
        </span>
      </div>

      <div
        aria-label={`${title} match list`}
        className="min-h-0 flex-1 space-y-2.5 overflow-y-auto overscroll-contain p-3"
      >
        {children}
      </div>
    </section>
  );
}
