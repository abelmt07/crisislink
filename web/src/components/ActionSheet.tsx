import { useEffect, useRef, useState } from "react";
import type { FormEvent } from "react";
import type { Match } from "../lib/types";
import { formatItemName, formatNumber } from "../lib/format";
import { Button } from "./ui";

type Props = {
  match: Match;
  mode: "deliver" | "reject";
  busy: boolean;
  onCancel: () => void;
  onConfirm: (receivedQty?: number) => void;
};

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
      <form onSubmit={submit} className="space-y-5 p-6">
        <div className="space-y-1.5">
          <h2 id="sheet-title" className="font-display text-lg font-semibold text-fg">
            {isDeliver ? "Record delivery" : "Reject match"}
          </h2>
          <p className="text-sm text-fg-soft">
            {formatItemName(match.requested_item)} · {match.supplying_org} → {match.requesting_org}
          </p>
        </div>

        {isDeliver ? (
          <div className="space-y-2.5">
            <label htmlFor="received-qty" className="block text-xs font-medium text-fg-soft">
              Units delivered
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
              className="h-11 w-full rounded-lg border border-line-strong bg-raised px-4 font-mono text-base tabular-nums text-fg focus:border-accent focus:outline-none"
            />
            <p id="received-help" className={`text-xs ${valid ? "text-fg-faint" : "text-critical"}`}>
              {valid
                ? shortfall > 0
                  ? `${formatNumber(shortfall)} units short · remainder reopens`
                  : "Full allocation received"
                : `Enter 1 to ${formatNumber(match.matched_qty)}`}
            </p>
          </div>
        ) : (
          <p className="text-sm text-fg-soft">
            Returns {formatNumber(match.matched_qty)} units to supplier stock.
          </p>
        )}

        <div className="flex flex-wrap justify-end gap-3 pt-1">
          <Button variant="ghost" onClick={onCancel} disabled={busy}>
            Cancel
          </Button>
          <Button
            type="submit"
            variant={isDeliver ? "primary" : "secondary"}
            loading={busy}
            disabled={isDeliver && !valid}
          >
            {isDeliver ? "Confirm delivery" : "Reject match"}
          </Button>
        </div>
      </form>
    </dialog>
  );
}
