import { useRouter } from "@void/react";
import { useState } from "react";
import type { Seat } from "../../lib/bridge";
import { errorText } from "../../lib/fetch-error";
import type { ReviewBoard } from "../../lib/review/info";
import { startLab } from "../../lib/review/lab";
import type { Step } from "../../lib/review/pipeline";
import { reviewBoard } from "../../lib/review/pipeline";
import { awake } from "../../lib/wake-lock";

export interface ReviewRun {
  step: Step | null;
  error: string | null;
  /** `again`: read the auction again instead of reusing the saved reading. */
  start: (again: boolean) => Promise<void>;
}

/** Runs the review of a board and refreshes the page when it is saved. */
export function useReviewRun(a: {
  id: number;
  board: ReviewBoard;
  hero: Seat;
  scoring: string;
}): ReviewRun {
  const router = useRouter();
  const [step, setStep] = useState<Step | null>(null);
  const [error, setError] = useState<string | null>(null);
  return {
    step,
    error,
    async start(again) {
      setError(null);
      const lab = startLab();
      try {
        await awake(() => reviewBoard({ lab, ...a, again, onStep: setStep }));
        await router.refresh();
      } catch (error_) {
        setError(errorText(error_));
      } finally {
        lab.close();
        setStep(null);
      }
    },
  };
}
