import { useState } from "react";
import type { FormEvent } from "react";
import { useMutation } from "@tanstack/react-query";
import { Sparkle } from "@phosphor-icons/react";
import { post } from "../lib/api";
import type { IntakeDraft } from "../lib/types";
import { TextAreaField } from "./form";
import { Button } from "./ui";

type Props = {
  value?: string;
  onDraft: (draft: IntakeDraft, sourceReport: string) => void;
  onMessageChange?: (text: string) => void;
};

const SCENARIOS = [
  {
    label: "Zone-B water cutoff",
    text: "Need 450 litres of drinking water in Zone-B. Main coastal bridge is cut off, urgent shelter shortage.",
  },
  {
    label: "Zone-A trauma kits",
    text: "Critical request from North Basin Field Clinic in Zone-A: 160 trauma surgical kits needed immediately.",
  },
  {
    label: "Zone-A power failure",
    text: "Power outage at Zone-A triage ward. Need 12 diesel field generators urgently before nightfall.",
  },
] as const;

export default function IntakePanel({
  value,
  onDraft,
  onMessageChange,
}: Props) {
  const [internalMessage, setInternalMessage] = useState("");
  const [error, setError] = useState<string | null>(null);

  const message = value !== undefined ? value : internalMessage;
  const trimmedMessage = message.trim();

  const updateMessage = (next: string) => {
    setError(null);
    if (value === undefined) {
      setInternalMessage(next);
    }
    onMessageChange?.(next);
  };

  const selectScenario = (text: string) => {
    updateMessage(text);
    const el = document.getElementById("intake-text") as HTMLTextAreaElement | null;
    el?.focus();
  };

  const read = useMutation({
    mutationFn: () =>
      post<IntakeDraft>("/api/intake/extract", { text: trimmedMessage }),
    onMutate: () => setError(null),
    onSuccess: (draft) => onDraft(draft, trimmedMessage),
    onError: (failure) =>
      setError(
        failure instanceof Error
          ? failure.message
          : "The message could not be read.",
      ),
  });

  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (trimmedMessage) read.mutate();
  };

  return (
    <div className="space-y-4 rounded-2xl border border-line bg-panel p-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="text-sm font-semibold text-fg">Field report intake</p>
          <p className="mt-0.5 text-xs text-fg-faint">
            Extract structured request fields for review
          </p>
        </div>

        <span className="text-xs font-medium text-fg-faint">
          Manual confirmation required
        </span>
      </div>

      {/* Quick-fill Scenario Chips */}
      <div className="flex flex-wrap items-center gap-2 border-y border-line py-3">
        <span className="text-xs font-medium text-fg-faint">Samples:</span>
        {SCENARIOS.map((scenario) => {
          const active = message === scenario.text;
          return (
            <button
              key={scenario.label}
              type="button"
              aria-pressed={active}
              onClick={() => selectScenario(scenario.text)}
              className={`rounded-full border px-3 py-1 text-xs font-medium transition-colors ${
                active
                  ? "border-accent-line bg-accent-soft text-accent"
                  : "border-line-strong bg-raised text-fg-soft hover:border-accent-line hover:text-fg"
              }`}
            >
              {scenario.label}
            </button>
          );
        })}
      </div>

      <form onSubmit={submit} noValidate className="space-y-4">
        <div>
          <TextAreaField
            id="intake-text"
            label="Field report"
            value={message}
            onChange={(event) => updateMessage(event.target.value)}
            maxLength={1000}
            rows={8}
            placeholder="Need 200 litres of drinking water in Zone-B. The bridge is cut off, so this is urgent."
          />

          <div className="mt-2.5 flex items-center justify-between gap-2">
            {message.length > 0 ? (
              <button
                type="button"
                onClick={() => updateMessage("")}
                className="text-xs font-medium text-fg-faint transition-colors hover:text-fg"
              >
                Clear text
              </button>
            ) : (
              <span />
            )}
            <span
              className={`font-mono text-xs tabular-nums ${
                message.length >= 950 ? "text-high" : "text-fg-faint"
              }`}
              aria-live="polite"
            >
              {message.length.toLocaleString()} / 1,000
            </span>
          </div>
        </div>

        {error && (
          <div
            role="alert"
            className="rounded-xl border border-critical-line bg-critical-soft px-4 py-3 text-sm text-fg"
          >
            {error}
          </div>
        )}

        <div className="flex items-center justify-end gap-3 border-t border-line pt-4">
          <Button
            type="submit"
            variant="primary"
            loading={read.isPending}
            disabled={!trimmedMessage}
            icon={<Sparkle size={15} weight="fill" aria-hidden="true" />}
            className="rounded-full px-5"
          >
            Read report
          </Button>
        </div>
      </form>
    </div>
  );
}
