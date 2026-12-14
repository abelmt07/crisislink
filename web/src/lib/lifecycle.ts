import type { MatchStatus } from "./types";

export type Action = "confirm" | "dispatch" | "deliver" | "reject";

export const COLUMNS: { status: MatchStatus; label: string; detail: string }[] = [
  { status: "PENDING", label: "Pending", detail: "Awaiting confirmation" },
  { status: "CONFIRMED", label: "Confirmed", detail: "Reserved by supplier" },
  { status: "DISPATCHED", label: "Dispatched", detail: "In transit" },
  { status: "COMPLETED", label: "Completed", detail: "Delivered" },
];

export const TRANSITIONS: Record<
  Action,
  { label: string; from: MatchStatus[]; to: MatchStatus }
> = {
  confirm: { label: "Confirm", from: ["PENDING"], to: "CONFIRMED" },
  dispatch: { label: "Dispatch", from: ["CONFIRMED"], to: "DISPATCHED" },
  deliver: { label: "Deliver", from: ["DISPATCHED"], to: "COMPLETED" },
  reject: {
    label: "Reject",
    from: ["PENDING", "CONFIRMED", "DISPATCHED"],
    to: "REJECTED",
  },
};

export function actionsFor(status: MatchStatus): Action[] {
  return (Object.keys(TRANSITIONS) as Action[]).filter((action) =>
    TRANSITIONS[action].from.includes(status),
  );
}

export function actionForDrop(
  from: MatchStatus,
  to: MatchStatus | "REJECTED",
): Action | null {
  if (from === to) return null;
  for (const action of Object.keys(TRANSITIONS) as Action[]) {
    const spec = TRANSITIONS[action];
    if (spec.from.includes(from) && spec.to === to) {
      return action;
    }
  }
  return null;
}
