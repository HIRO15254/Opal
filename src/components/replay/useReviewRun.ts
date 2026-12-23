import { useRouter } from "@void/react";
import { useState } from "react";
import { fetch } from "void/client";
import type { ModelId } from "../../lib/claude-models";
import { errorText } from "../../lib/fetch-error";
import { awake } from "../../lib/wake-lock";

export interface ReviewRun {
  running: boolean;
  error: string | null;
  start: (model: ModelId) => Promise<void>;
}

/** Has Claude write about a board and refreshes the page when it is saved. */
export function useReviewRun(id: number): ReviewRun {
  const router = useRouter();
  const [running, setRunning] = useState(false);
  const [error, setError] = useState<string | null>(null);
  return {
    running,
    error,
    async start(model) {
      setError(null);
      setRunning(true);
      try {
        await awake(async () => {
          await fetch("/api/boards/[id]/review", {
            method: "POST",
            params: { id: String(id) },
            body: { model },
          });
          await router.refresh();
        });
      } catch (error_) {
        setError(errorText(error_));
      } finally {
        setRunning(false);
      }
    },
  };
}
