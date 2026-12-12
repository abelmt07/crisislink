import type { MatchStatus } from "./types";

export type Action = "confirm" | "dispatch" | "deliver" | "reject";

/** The four visible columns on the board. Rejected matches sit in their own collapsed area. */
export const COLUMNS: { status: MatchStatus; label: string; detail: string }[] = [
  { status: "PENDING", label: "Pending", detail: "Waiting for confirmation" },
  { status: "CONFIRMED", label: "Confirmed", detail: "Agreed, not yet sent" },
  { status: "DISPATCHED", label: "Dispatched", detail: "On the way" },
  { status: "COMPLETED", label: "Completed", detail: "Delivered" },
];

/**
 * Mirrors db_sql.MATCH_TRANSITIONS. The server still checks every move,
 * so this only decides which buttons and drops are offered.
 */
export const TRANSITIONS: Record<Action, { from: MatchStatus[]; to: MatchStatus; label: string }> = {
  confirm: { from: ["PENDING"], to: "CONFIRMED", label: "Confirm" },
  dispatch: { from: ["CONFIRMED"], to: "DISPATCHED", label: "Mark dispatched" },
  deliver: { from: ["DISPATCHED"], to: "COMPLETED", label: "Mark delivered" },
  reject: { from: ["PENDING", "CONFIRMED"], to: "REJECTED", label: "Reject" },
};

const ACTIONS = Object.keys(TRANSITIONS) as Action[];

/** The actions a match in this status can take. */
export function actionsFor(status: MatchStatus): Action[] {
  return ACTIONS.filter((action) => TRANSITIONS[action].from.includes(status));
}

/** The action a drop should trigger, or null when the move is not allowed. */
export function actionForDrop(from: MatchStatus, target: MatchStatus | "REJECTED"): Action | null {
  if (target === "REJECTED") {
    return TRANSITIONS.reject.from.includes(from) ? "reject" : null;
  }
  return ACTIONS.find((action) => TRANSITIONS[action].to === target && TRANSITIONS[action].from.includes(from)) ?? null;
}
