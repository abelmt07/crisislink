import { useLayoutEffect, useRef, useState } from "react";
import type { DragEvent, ReactNode } from "react";
import gsap from "gsap";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { get, post } from "../lib/api";
import { formatNumber, titleCase } from "../lib/format";
import type { ActionResult, Match, MatchStatus, QueueItem } from "../lib/types";
import { actionForDrop, COLUMNS, TRANSITIONS } from "../lib/lifecycle";
import type { Action } from "../lib/lifecycle";
import { Button, EmptyState, ErrorState, Skeleton, UrgencyPill } from "../components/ui";
import MatchCard from "../components/MatchCard";
import ActionSheet from "../components/ActionSheet";

type Notice = { tone: "ok" | "err" | "info"; text: string };
type Pending = { match: Match; mode: "deliver" | "reject" };
type Target = MatchStatus | "REJECTED";

export default function MatchesPage() {
  const queryClient = useQueryClient();
  const [actor, setActor] = useState("Coordinator");
  const [notice, setNotice] = useState<Notice | null>(null);
  const [pending, setPending] = useState<Pending | null>(null);
  const [dragged, setDragged] = useState<Match | null>(null);
  const [dropTarget, setDropTarget] = useState<Target | null>(null);
  const [revealIds, setRevealIds] = useState<number[]>([]);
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
    mutationFn: ({ match, action, received }: { match: Match; action: Action; received?: number }) =>
      post<ActionResult>(`/api/matches/${match.match_id}/action`, {
        action,
        actor: actor.trim() || "Coordinator",
        received_qty: received ?? null,
      }),
    // Move the card at once, then put it back if the server refuses.
    onMutate: async ({ match, action }) => {
      await queryClient.cancelQueries({ queryKey: ["matches"] });
      const previous = queryClient.getQueryData<Match[]>(["matches"]);
      const to = TRANSITIONS[action].to;
      queryClient.setQueryData<Match[]>(["matches"], (rows) =>
        rows?.map((row) => (row.match_id === match.match_id ? { ...row, match_status: to } : row)),
      );
      return { previous };
    },
    onError: (error, _variables, context) => {
      if (context?.previous) queryClient.setQueryData(["matches"], context.previous);
      setNotice({ tone: "err", text: error instanceof Error ? error.message : "That change could not be saved." });
    },
    onSuccess: (result) => {
      const shortfall =
        result.shortfall_qty > 0 ? ` ${formatNumber(result.shortfall_qty)} units reopened for re-matching.` : "";
      setNotice({
        tone: "ok",
        text: `Match #${result.match_id} is now ${result.to.toLowerCase()}. The request is ${result.request_status.toLowerCase()}.${shortfall}`,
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
          text: "No new matches. Either nothing is open, or no compatible supply is left.",
        });
        return;
      }
      setNotice({
        tone: "ok",
        text: `${formatNumber(result.created)} ${result.created === 1 ? "match" : "matches"} created. ${
          result.created === 1 ? "It is" : "They are"
        } now in Pending.`,
      });
      setRevealIds(result.matches.map((match) => match.match_id));
    },
    onError: (error) => {
      setNotice({ tone: "err", text: error instanceof Error ? error.message : "Auto-match could not run." });
    },
    onSettled: refreshAll,
  });

  const rows = matches.data ?? [];
  const byStatus = (status: MatchStatus) => rows.filter((row) => row.match_status === status);
  const rejected = byStatus("REJECTED");
  const inFlight = byStatus("CONFIRMED").length + byStatus("DISPATCHED").length;
  const waiting = byStatus("PENDING").length;

  // Once the new matches are on screen, fan them into the board one after another.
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
    // Keep the highlight on the new cards, but stop it from replaying on every refresh.
    const timer = window.setTimeout(() => setRevealIds([]), cards.length * 140 + 2000);
    return () => window.clearTimeout(timer);
  }, [rows, revealIds]);

  /** Deliveries and rejections open a sheet first. Everything else acts straight away. */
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
        text: `A ${titleCase(match.match_status)} match cannot move to ${titleCase(target)}.`,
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

  return (
    <div className="space-y-12">
      <header className="flex flex-wrap items-end justify-between gap-6">
        <div className="space-y-3">
          <p className="text-base text-fg-soft">
            {inFlight} in progress, {waiting} waiting for confirmation.
          </p>
          <h1 className="font-display text-3xl leading-none font-semibold tracking-display">Matches</h1>
        </div>
        <div className="flex flex-wrap items-end gap-4">
          <div className="space-y-2">
            <label htmlFor="actor" className="block text-sm font-medium text-fg-soft">
              Acting as
            </label>
            <input
              id="actor"
              value={actor}
              onChange={(event) => setActor(event.target.value)}
              maxLength={60}
              className="h-11 w-56 rounded-md border border-line-strong bg-raised px-4 text-base text-fg focus:border-accent focus:outline-none"
            />
          </div>
          <Button
            variant="primary"
            loading={autoMatch.isPending}
            disabled={act.isPending}
            onClick={() => autoMatch.mutate()}
          >
            Run auto-match
          </Button>
        </div>
      </header>

      <div role="status" aria-live="polite">
        {notice && (
          <div
            className={`rounded-md border px-6 py-4 text-sm ${
              notice.tone === "ok"
                ? "border-low-line bg-low-soft text-fg"
                : notice.tone === "err"
                  ? "border-critical-line bg-critical-soft text-fg"
                  : "border-line-strong bg-raised text-fg-soft"
            }`}
          >
            {notice.text}
          </div>
        )}
      </div>

      {matches.isError && (
        <ErrorState
          message={matches.error instanceof Error ? matches.error.message : "The matches could not be loaded."}
          onRetry={() => {
            void matches.refetch();
          }}
        />
      )}

      {matches.isPending ? (
        <div className="grid gap-4 lg:grid-cols-4">
          {[0, 1, 2, 3].map((i) => (
            <Skeleton key={i} className="h-72" />
          ))}
        </div>
      ) : (
        <>
          <div ref={boardRef} className="grid gap-4 lg:grid-cols-4">
            {COLUMNS.map((column) => {
              const items = byStatus(column.status);
              return (
                <Column
                  key={column.status}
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
                      onAct={(action) => request(match, action)}
                      onDragStart={setDragged}
                      onDragEnd={endDrag}
                    />
                  ))}
                  {items.length === 0 && <p className="text-sm text-fg-faint">Nothing here yet.</p>}
                </Column>
              );
            })}
          </div>

          <details
            className={`rounded-md border ${dropTarget === "REJECTED" ? "border-accent-line bg-accent-soft" : "border-line"}`}
            onDragOver={canDrop("REJECTED")}
            onDragLeave={() => setDropTarget(null)}
            onDrop={dropOn("REJECTED")}
          >
            <summary className="cursor-pointer px-5 py-4 text-sm font-medium text-fg-soft hover:text-fg">
              Rejected ({rejected.length}). Drop a match here to reject it.
            </summary>
            <div className="space-y-4 border-t border-line p-5">
              {rejected.length === 0 && <p className="text-sm text-fg-faint">No rejected matches.</p>}
              {rejected.map((match) => (
                <MatchCard key={match.match_id} match={match} busy={false} onAct={() => undefined} />
              ))}
            </div>
          </details>
        </>
      )}

      <section aria-labelledby="queue-heading" className="space-y-6">
        <div className="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-2">
          <h2 id="queue-heading" className="font-display text-xl font-semibold">
            All open requests
          </h2>
          <p className="text-sm text-fg-faint">
            {queue.data ? `${queue.data.length} still short of stock, most urgent first` : "Loading"}
          </p>
        </div>

        {queue.isError && (
          <ErrorState message="The open requests could not be loaded." onRetry={() => void queue.refetch()} />
        )}

        {queue.isPending && <Skeleton className="h-48" />}

        {queue.data && queue.data.length === 0 && (
          <EmptyState title="Nothing is short" body="Every open request has enough stock allocated." />
        )}

        {queue.data && queue.data.length > 0 && (
          <ol className="divide-y divide-line">
            {queue.data.map((item, index) => (
              <li
                key={item.request_id}
                className="queue-row grid grid-cols-[32px_minmax(0,1fr)_auto] items-start gap-4 py-4"
              >
                <span className="pt-1 font-mono text-sm text-fg-faint">{String(index + 1).padStart(2, "0")}</span>
                <div className="min-w-0 space-y-1">
                  <p className="truncate font-medium">{item.resource_name}</p>
                  <p className="truncate text-sm text-fg-soft">
                    {formatNumber(item.unmet_qty ?? item.quantity)} units short, {item.org_name}, {item.zone}
                  </p>
                </div>
                <UrgencyPill level={item.urgency} />
              </li>
            ))}
          </ol>
        )}
      </section>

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
            act.mutate({ match: current.match, action: current.mode, received: receivedQty });
          }}
        />
      )}
    </div>
  );
}

function Column({
  title,
  detail,
  count,
  highlighted,
  onDragOver,
  onDragLeave,
  onDrop,
  children,
}: {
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
      className={`flex min-h-72 flex-col gap-4 rounded-md border p-4 transition-colors duration-200 ${
        highlighted ? "border-accent-line bg-accent-soft" : "border-line"
      }`}
    >
      <div className="flex items-baseline justify-between gap-3 px-1">
        <div>
          <h2 className="font-display text-base font-semibold">{title}</h2>
          <p className="text-xs text-fg-faint">{detail}</p>
        </div>
        <span className="font-mono text-sm text-fg-soft">{count}</span>
      </div>
      <div className="flex flex-col gap-3">{children}</div>
    </section>
  );
}
