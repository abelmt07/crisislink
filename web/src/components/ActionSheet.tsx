import { useEffect, useRef, useState } from "react";
import type { FormEvent } from "react";
import type { Match } from "../lib/types";
import { formatNumber } from "../lib/format";
import { Button } from "./ui";

type Props = {
  match: Match;
  mode: "deliver" | "reject";
  busy: boolean;
  onCancel: () => void;
  onConfirm: (receivedQty?: number) => void;
};

/**
 * A dialog for the two actions that need a second look: recording what arrived,
 * and rejecting a match (which returns its stock to the supplier).
 */
export default function ActionSheet({ match, mode, busy, onCancel, onConfirm }: Props) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const [received, setReceived] = useState(String(match.matched_qty));

  useEffect(() => {
    const dialog = dialogRef.current;
    if (dialog && !dialog.open) dialog.showModal();
  }, []);

  const value = Number(received);
  const valid = Number.isInteger(value) && value >= 1 && value <= match.matched_qty;
  const shortfall = valid ? match.matched_qty - value : 0;
  const isDeliver = mode === "deliver";

  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (busy) return;
    if (isDeliver) {
      if (valid) onConfirm(value);
    } else {
      onConfirm();
    }
  };

  return (
    <dialog ref={dialogRef} onClose={onCancel} aria-labelledby="sheet-title" className="palette">
      <form onSubmit={submit} className="space-y-6 p-6">
        <div className="space-y-2">
          <h2 id="sheet-title" className="font-display text-xl font-semibold">
            {isDeliver ? "Record delivery" : "Reject this match"}
          </h2>
          <p className="text-sm text-fg-soft">
            {match.requested_item} from {match.supplying_org} to {match.requesting_org}
          </p>
        </div>

        {isDeliver ? (
          <div className="space-y-3">
            <label htmlFor="received-qty" className="block text-sm font-medium">
              Units that arrived
            </label>
            <input
              id="received-qty"
              type="number"
              inputMode="numeric"
              min={1}
              max={match.matched_qty}
              step={1}
              value={received}
              autoFocus
              onChange={(event) => setReceived(event.target.value)}
              aria-invalid={!valid}
              aria-describedby="received-help"
              className="h-11 w-full rounded-md border border-line-strong bg-raised px-4 font-mono text-base text-fg focus:border-accent focus:outline-none"
            />
            <p id="received-help" className={`text-sm ${valid ? "text-fg-soft" : "text-critical"}`}>
              {valid
                ? shortfall > 0
                  ? `${formatNumber(shortfall)} units short. The request reopens for re-matching.`
                  : "Everything arrived. The request closes once all its matches are complete."
                : `Enter a whole number from 1 to ${formatNumber(match.matched_qty)}.`}
            </p>
          </div>
        ) : (
          <p className="text-sm text-fg-soft">
            The {formatNumber(match.matched_qty)} units go back to the supplier's stock. The match stays on
            record as rejected.
          </p>
        )}

        <div className="flex flex-wrap justify-end gap-3">
          <Button variant="ghost" onClick={onCancel} disabled={busy}>
            Cancel
          </Button>
          <Button
            type="submit"
            variant={isDeliver ? "primary" : "secondary"}
            loading={busy}
            disabled={isDeliver && !valid}
          >
            {isDeliver ? "Record delivery" : "Reject match"}
          </Button>
        </div>
      </form>
    </dialog>
  );
}
