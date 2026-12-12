import { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { ApiError, post } from "./api";
import type { CreatedResponse } from "./types";

/**
 * Posts a new record. Returns the mutation, the server's per-field messages, and one
 * form-level message. After a success it refreshes everything that shows this data.
 */
export function useCreate({
  path,
  afterSuccess,
}: {
  path: string;
  afterSuccess: (response: CreatedResponse) => void;
}) {
  const queryClient = useQueryClient();
  const [serverErrors, setServerErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);

  const mutation = useMutation({
    mutationFn: (body: unknown) => post<CreatedResponse>(path, body),
    onMutate: () => {
      setServerErrors({});
      setFormError(null);
    },
    onSuccess: (response) => {
      afterSuccess(response);
      for (const key of ["command", "queue", "matches", "organizations"]) {
        void queryClient.invalidateQueries({ queryKey: [key] });
      }
    },
    onError: (error) => {
      if (error instanceof ApiError && Object.keys(error.fields).length > 0) {
        setServerErrors(error.fields);
      }
      setFormError(error instanceof Error ? error.message : "That could not be saved. Try again.");
    },
  });

  return { mutation, serverErrors, formError };
}
