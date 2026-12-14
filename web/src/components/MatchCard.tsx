import type { DragEvent, KeyboardEvent } from "react";
import { ArrowRight, ArrowsOutSimple } from "@phosphor-icons/react";
import type { Match } from "../lib/types";
import type { Action } from "../lib/lifecycle";
import { actionsFor, TRANSITIONS } from "../lib/lifecycle";
import { formatItemName, formatNumber } from "../lib/format";
import { Button, UrgencyPill } from "./ui";

type Props = {
  match: Match;
  busy: boolean;
  fresh?: boolean;
  selected?: boolean;
  onAct: (action: Action) => void;
  onInspect?: (match: Match) => void;
  onDragStart?: (match: Match) => void;
  onDragEnd?: () => void;
};

const URGENCY_DOT: Record<string, string> = {
  CRITICAL: "bg-critical",
  HIGH: "bg-high",
  MEDIUM: "bg-medium",
  LOW: "bg-low",
};

export default function MatchCard({
  match,
  busy,
  fresh = false,
  selected = false,
  onAct,
  onInspect,
  onDragStart,
  onDragEnd,
}: Props) {
  const actions = actionsFor(match.match_status);
  const draggable = actions.length > 0 && !busy;
  const crossZone = match.supply_zone !== match.request_zone;
  const dotTone = URGENCY_DOT[match.urgency] ?? "bg-fg-muted";

  const handleDragStart = (event: DragEvent<HTMLElement>) => {
    event.dataTransfer.setData("text/plain", String(match.match_id));
    event.dataTransfer.effectAllowed = "move";
    onDragStart?.(match);
  };

  const handleCardKeyDown = (event: KeyboardEvent<HTMLElement>) => {
    if (!onInspect) return;
    if (event.key === "Enter" || event.key === " ") {
      if (event.target === event.currentTarget) {
        event.preventDefault();
        onInspect(match);
      }
    }
  };

  return (
    <article
      draggable={draggable}
      onDragStart={handleDragStart}
      onDragEnd={onDragEnd}
      onClick={() => onInspect?.(match)}
      onKeyDown={handleCardKeyDown}
      tabIndex={onInspect ? 0 : undefined}
      data-new={fresh ? "true" : undefined}
      aria-label={`Match #${match.match_id}, ${formatItemName(match.requested_item)}, ${formatNumber(match.matched_qty)} allocated`}
      className={`group relative flex flex-col gap-2.5 overflow-hidden rounded-xl border bg-panel p-3.5 transition-all duration-200 ${
        selected
          ? "border-accent bg-raised shadow-[0_0_0_1px_var(--color-accent-line)]"
          : fresh
            ? "border-accent-line bg-panel"
            : "border-line hover:border-line-strong hover:bg-raised/70"
      } ${onInspect ? "cursor-pointer" : ""} ${
        draggable ? "cursor-grab active:cursor-grabbing" : ""
      } ${busy ? "opacity-60" : ""}`}
    >
      {/* Top row: ID + Urgency */}
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <span className={`h-2 w-2 rounded-full ${dotTone}`} aria-hidden="true" />
          <span className="font-mono text-xs tabular-nums text-fg-faint">
            #{String(match.match_id).padStart(4, "0")}
          </span>
        </div>

        <div className="flex items-center gap-1.5">
          <UrgencyPill level={match.urgency} />
          {onInspect && (
            <span
              aria-hidden="true"
              className="inline-flex h-6 w-6 items-center justify-center rounded-full text-fg-faint opacity-0 transition-opacity group-hover:opacity-100"
            >
              <ArrowsOutSimple size={13} />
            </span>
          )}
        </div>
      </div>

      {/* Main row: Resource Title + Bold Qty */}
      <div className="flex items-baseline justify-between gap-3">
        <h3 className="min-w-0 flex-1 truncate text-sm font-semibold text-fg">
          {formatItemName(match.requested_item)}
        </h3>
        <div className="shrink-0 text-right">
          <span className="font-display text-xl font-semibold leading-none tracking-tight tabular-nums text-fg">
            {formatNumber(match.matched_qty)}
          </span>
          <span className="ml-1 text-[11px] text-fg-faint">units</span>
        </div>
      </div>

      {/* Flat inline transfer line */}
      <div className="flex items-center justify-between gap-2 text-xs">
        <div className="flex min-w-0 items-center gap-1.5 text-fg-soft">
          <span className="truncate">{match.supply_zone}</span>
          <ArrowRight
            size={12}
            className="shrink-0 text-accent"
            aria-hidden="true"
          />
          <span className="truncate font-medium text-fg">{match.request_zone}</span>
        </div>

        <span
          className={`shrink-0 font-mono text-[11px] whitespace-nowrap ${
            crossZone ? "text-accent" : "text-fg-faint"
          }`}
        >
          {crossZone ? "Transfer" : "Local"}
        </span>
      </div>

      {/* Streamlined Quick Actions */}
      {actions.length > 0 && (
        <div
          className="flex items-center gap-2 border-t border-line pt-2.5"
          onClick={(event) => event.stopPropagation()}
        >
          {actions.map((action) => (
            <Button
              key={action}
              size="sm"
              variant={
                action === "confirm"
                  ? "primary"
                  : action === "reject"
                    ? "ghost"
                    : "secondary"
              }
              disabled={busy}
              onClick={() => onAct(action)}
              className="flex-1 rounded-lg"
            >
              {TRANSITIONS[action].label}
            </Button>
          ))}
        </div>
      )}
    </article>
  );
}
