import type { DragEvent } from "react";
import type { Match } from "../lib/types";
import type { Action } from "../lib/lifecycle";
import { actionsFor, TRANSITIONS } from "../lib/lifecycle";
import { formatNumber } from "../lib/format";
import { Button, UrgencyPill } from "./ui";

type Props = {
  match: Match;
  busy: boolean;
  /** True for matches created by the latest auto-match run, so the reveal can find them. */
  fresh?: boolean;
  onAct: (action: Action) => void;
  onDragStart?: (match: Match) => void;
  onDragEnd?: () => void;
};

/** One match. Every action is a real button, so the board works without a mouse. */
export default function MatchCard({ match, busy, fresh = false, onAct, onDragStart, onDragEnd }: Props) {
  const actions = actionsFor(match.match_status);
  const draggable = actions.length > 0 && !busy;

  const handleDragStart = (event: DragEvent<HTMLElement>) => {
    event.dataTransfer.setData("text/plain", String(match.match_id));
    event.dataTransfer.effectAllowed = "move";
    onDragStart?.(match);
  };

  return (
    <article
      draggable={draggable}
      onDragStart={handleDragStart}
      onDragEnd={onDragEnd}
      data-new={fresh ? "true" : undefined}
      aria-label={`Match ${match.match_id}, ${match.requested_item}, ${match.match_status.toLowerCase()}`}
      className={`space-y-4 rounded-md border bg-panel p-5 transition-colors duration-200 hover:border-line-strong ${
        fresh ? "border-accent-line" : "border-line"
      } ${draggable ? "cursor-grab active:cursor-grabbing" : ""} ${busy ? "opacity-60" : ""}`}
    >
      <div className="flex items-start justify-between gap-3">
        <p className="font-medium">{match.requested_item}</p>
        <UrgencyPill level={match.urgency} />
      </div>

      <div className="space-y-1 text-sm">
        <p className="text-fg-soft">
          {formatNumber(match.matched_qty)} units from {match.supplying_org}
        </p>
        <p className="text-fg-faint">
          For {match.requesting_org}, {match.supply_zone} to {match.request_zone}
        </p>
      </div>

      {actions.length > 0 && (
        <div className="flex flex-wrap gap-2 pt-1">
          {actions.map((action) => (
            <Button
              key={action}
              variant={action === "confirm" ? "primary" : action === "reject" ? "ghost" : "secondary"}
              disabled={busy}
              onClick={() => onAct(action)}
              className="px-3"
            >
              {TRANSITIONS[action].label}
            </Button>
          ))}
        </div>
      )}
    </article>
  );
}
