import { useState } from "react";
import type { FormEvent } from "react";
import { useMutation } from "@tanstack/react-query";
import { post } from "../lib/api";
import type { IntakeDraft } from "../lib/types";
import { TextAreaField } from "./form";
import { Button } from "./ui";

type Props = { onDraft: (draft: IntakeDraft) => void };

/**
 * Turns one pasted report into suggested request fields. Nothing is saved here:
 * the suggestions open in the request form, where a person checks them first.
 */
export default function IntakePanel({ onDraft }: Props) {
  const [message, setMessage] = useState("");
  const [error, setError] = useState<string | null>(null);

  const read = useMutation({
    mutationFn: () => post<IntakeDraft>("/api/intake/extract", { text: message.trim() }),
    onMutate: () => setError(null),
    onSuccess: (draft) => onDraft(draft),
    onError: (failure) => setError(failure instanceof Error ? failure.message : "The message could not be read."),
  });

  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (message.trim()) read.mutate();
  };

  return (
    <form onSubmit={submit} noValidate className="space-y-6">
      <TextAreaField
        id="intake-text"
        label="Report"
        hint="Paste or type what was reported, up to 1,000 characters. The fields are suggestions, and nothing is saved until you press Log request."
        value={message}
        onChange={(event) => setMessage(event.target.value)}
        maxLength={1000}
        placeholder="Need 200 litres of drinking water in Zone-B. The bridge is cut off, so this is urgent."
      />

      {error && (
        <div role="alert" className="rounded-md border border-critical-line bg-critical-soft px-6 py-4 text-sm">
          {error}
        </div>
      )}

      <div className="flex justify-end">
        <Button type="submit" variant="primary" loading={read.isPending} disabled={!message.trim()}>
          Read report
        </Button>
      </div>
    </form>
  );
}
