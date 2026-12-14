import { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { post } from "./api";
import type { CreatedResponse } from "./types";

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
    mutationFn: (payload: Record<string, unknown>) =>
      post<CreatedResponse>(path, payload),
    onMutate: () => {
      setServerErrors({});
      setFormError(null);
    },
    onSuccess: (response) => {
      for (const key of ["command", "queue", "organizations", "table", "audit"]) {
        void queryClient.invalidateQueries({ queryKey: [key] });
      }
      afterSuccess(response);
    },
    onError: (error) => {
      if (error instanceof Error) {
        setFormError(error.message);
      } else {
        setFormError("The record could not be saved.");
      }
    },
  });

  return { mutation, serverErrors, formError };
}
