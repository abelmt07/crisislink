import { useEffect, useRef } from "react";
import { motion, useReducedMotion } from "motion/react";
import type { AuditEvent } from "../lib/types";
import { formatDateTime, timeAgo } from "../lib/format";
import { EmptyState } from "./ui";

const ENTITY: Record<string, string> = {
  REQUEST: "Request",
  SUPPLY: "Supply",
  MATCH: "Match",
  ORG: "Organisation",
};

const ACTION: Record<string, string> = {
  CREATED: "created",
  CONFIRM: "confirmed",
  DISPATCH: "dispatched",
  DELIVER: "delivered",
  REJECT: "rejected",
};

const ACTION_DOT: Record<string, string> = {
  CREATED: "bg-accent",
  CONFIRM: "bg-low",
  DISPATCH: "bg-active",
  DELIVER: "bg-low",
  REJECT: "bg-critical",
};

export function describeEvent(event: AuditEvent): string {
  const entity = ENTITY[event.entity_type] ?? event.entity_type;
  const action = ACTION[event.action] ?? event.action.toLowerCase();
  return `${entity} #${event.entity_id} ${action}`;
}

/** A ledger of changes. Only events that arrived since the last refresh get a highlight. */
export function ActivityList({ events }: { events: AuditEvent[] }) {
  const reduce = useReducedMotion();
  const known = useRef<Set<string> | null>(null);
  const previous = known.current;

  useEffect(() => {
    known.current = new Set(events.map((event) => event.event_id));
  }, [events]);

  if (events.length === 0) {
    return (
      <EmptyState
        title="No activity yet"
        body="Every operational change appears here."
      />
    );
  }

  return (
    <ol className="divide-y divide-line overflow-hidden rounded-xl border border-line bg-raised/25">
      {events.map((event) => {
        const isFresh = previous !== null && !previous.has(event.event_id);
        const dotTone = ACTION_DOT[event.action] ?? "bg-fg-muted";

        return (
          <motion.li
            key={event.event_id}
            className="flex items-start justify-between gap-3 px-4 py-3 transition-colors hover:bg-raised/65"
            initial={
              isFresh && !reduce
                ? { backgroundColor: "rgba(61, 214, 140, 0.14)" }
                : false
            }
            animate={{ backgroundColor: "rgba(61, 214, 140, 0)" }}
            transition={{ duration: reduce ? 0 : 1.8, ease: "easeOut" }}
          >
            <div className="flex min-w-0 items-start gap-3">
              <span
                aria-hidden="true"
                className={`mt-1.5 h-2 w-2 shrink-0 rounded-full ${dotTone}`}
              />
              <div className="min-w-0">
                <p className="text-sm font-medium text-fg">
                  {describeEvent(event)}
                </p>
                <p className="mt-0.5 truncate text-xs text-fg-faint">
                  {event.actor_name} · {event.zone}
                </p>
              </div>
            </div>

            <time
              dateTime={event.timestamp}
              title={formatDateTime(event.timestamp)}
              className="shrink-0 pt-0.5 font-mono text-[11px] tabular-nums text-fg-faint"
            >
              {timeAgo(event.timestamp)}
            </time>
          </motion.li>
        );
      })}
    </ol>
  );
}
