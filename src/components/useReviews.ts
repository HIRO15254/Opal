import { useRouter } from "@void/react";
import { useEffect, useRef, useState } from "react";
import { FetchError } from "void/client";
import type { Seat } from "../lib/bridge";
import { errorText } from "../lib/fetch-error";
import type { ReviewBoard } from "../lib/review/info";
import { startLab } from "../lib/review/lab";
import type { Step } from "../lib/review/pipeline";
import { reviewBoard } from "../lib/review/pipeline";
import { awake } from "../lib/wake-lock";

export interface Reviewable {
  id: number;
  board: ReviewBoard;
}

export interface Reviews {
  /** The board being reviewed now. */
  running: { id: number; boardNo: number; step: Step } | null;
  /** The ones after it. */
  waiting: Array<Reviewable>;
  /** Boards finished in this run, failed ones included. */
  done: number;
  failed: Array<{ boardNo: number; error: string }>;
  stopped: string | null;
  /** The run ends with the board being reviewed. */
  ending: boolean;
  /** Has boards reviewed, after those already waiting. */
  add: (boards: Array<Reviewable>) => void;
  stop: () => void;
}

/**
 * Reviews boards one after another, whether asked for singly or all together. The odds are
 * computed in this page's Web Worker, so the page has to stay open. A board that fails is listed
 * and the next one starts; a spent budget stops the run.
 */
export function useReviews(a: { hero: Seat; scoring: string }): Reviews {
  const router = useRouter();
  const [running, setRunning] = useState<Reviews["running"]>(null);
  const [waiting, setWaiting] = useState<Array<Reviewable>>([]);
  const [done, setDone] = useState(0);
  const [failed, setFailed] = useState<Reviews["failed"]>([]);
  const [stopped, setStopped] = useState<string | null>(null);
  const [ending, setEnding] = useState(false);
  // For the run, which outlives the renders it was started in.
  const queue = useRef<Array<Reviewable>>([]);
  const current = useRef<number | null>(null);
  const live = useRef(true);
  useEffect(() => {
    live.current = true;
    return () => {
      // Another page was opened: nothing further is started, nor paid for.
      live.current = false;
      queue.current = [];
    };
  }, []);

  const change = (next: Array<Reviewable>) => {
    queue.current = next;
    setWaiting(next);
  };

  const run = async () => {
    const lab = startLab();
    try {
      for (let next = queue.current.at(0); next; next = queue.current.at(0)) {
        change(queue.current.slice(1));
        const { id, board } = next;
        current.current = id;
        try {
          await reviewBoard({
            lab,
            id,
            board,
            hero: a.hero,
            scoring: a.scoring,
            again: false,
            onStep: (step) => setRunning({ id, boardNo: board.boardNo, step }),
          });
          if (live.current) {
            await router.refresh();
          }
        } catch (error) {
          if (error instanceof FetchError && error.status === 429) {
            change([]);
            setStopped(errorText(error));
          } else {
            setFailed((f) => [...f, { boardNo: board.boardNo, error: errorText(error) }]);
          }
        }
        setDone((n) => n + 1);
      }
    } finally {
      lab.close();
      current.current = null;
      setRunning(null);
      setEnding(false);
    }
  };

  return {
    running,
    waiting,
    done,
    failed,
    stopped,
    ending,
    add(boards) {
      const fresh = boards.filter(
        (b) => b.id !== current.current && !queue.current.some((q) => q.id === b.id),
      );
      if (fresh.length === 0) {
        return;
      }
      setStopped(null);
      const idle = current.current === null && queue.current.length === 0;
      change([...queue.current, ...fresh]);
      if (idle) {
        setDone(0);
        setFailed([]);
        void awake(run);
      }
    },
    stop() {
      change([]);
      setEnding(true);
      setStopped("中止しました。");
    },
  };
}
