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

export function describeEvent(event: AuditEvent): string {
  const entity = ENTITY[event.entity_type] ?? event.entity_type;
  const action = ACTION[event.action] ?? event.action.toLowerCase();
  return `${entity} #${event.entity_id} ${action}`;
}

/** A ledger of changes. Only events that arrived since the last refresh get a highlight. */
export function ActivityList({ events }: { events: AuditEvent[] }) {
  const reduce = useReducedMotion();
  // IDs seen on the previous render. Null until the first load, so the initial list does not flash.
  const known = useRef<Set<string> | null>(null);
  const previous = known.current;

  useEffect(() => {
    known.current = new Set(events.map((event) => event.event_id));
  }, [events]);

  if (events.length === 0) {
    return <EmptyState title="No activity yet" body="Every change is recorded here, with who made it and when." />;
  }

  return (
    <ol>
      {events.map((event) => {
        const isFresh = previous !== null && !previous.has(event.event_id);
        return (
          <motion.li
            key={event.event_id}
            className="grid grid-cols-[88px_minmax(0,1fr)] gap-x-6 border-b border-line py-4 last:border-b-0"
            initial={isFresh && !reduce ? { backgroundColor: "rgba(63, 224, 208, 0.14)" } : false}
            animate={{ backgroundColor: "rgba(63, 224, 208, 0)" }}
            transition={{ duration: reduce ? 0 : 1.8, ease: "easeOut" }}
          >
            <time
              dateTime={event.timestamp}
              title={formatDateTime(event.timestamp)}
              className="pt-0.5 font-mono text-xs text-fg-faint"
            >
              {timeAgo(event.timestamp)}
            </time>
            <div className="min-w-0">
              <p className="text-base text-fg">{describeEvent(event)}</p>
              <p className="mt-0.5 truncate text-sm text-fg-soft">
                {event.actor_name}, {event.zone}
              </p>
            </div>
          </motion.li>
        );
      })}
    </ol>
  );
}
