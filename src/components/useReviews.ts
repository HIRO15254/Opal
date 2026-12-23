import { useRouter } from "@void/react";
import { useEffect, useRef, useState } from "react";
import { fetch, FetchError } from "void/client";
import type { ModelId } from "../lib/claude-models";
import { errorText } from "../lib/fetch-error";
import { awake } from "../lib/wake-lock";

export interface Reviewable {
  id: number;
  boardNo: number;
}

interface Asked extends Reviewable {
  model: ModelId;
}

export interface Reviews {
  /** The board being reviewed now. */
  running: Reviewable | null;
  /** The ones after it. */
  waiting: Array<Reviewable>;
  /** Boards finished in this run, failed ones included. */
  done: number;
  failed: Array<{ boardNo: number; error: string }>;
  stopped: string | null;
  /** The run ends with the board being reviewed. */
  ending: boolean;
  /** Has boards reviewed, after those already waiting. */
  add: (boards: Array<Reviewable>, model: ModelId) => void;
  stop: () => void;
}

/**
 * Has Claude review boards one after another, whether asked for singly or all together; the page
 * has to stay open, for it asks for the next. A board that fails is listed and the next one
 * starts; a spent budget stops the run.
 */
export function useReviews(): Reviews {
  const router = useRouter();
  const [running, setRunning] = useState<Reviews["running"]>(null);
  const [waiting, setWaiting] = useState<Array<Reviewable>>([]);
  const [done, setDone] = useState(0);
  const [failed, setFailed] = useState<Reviews["failed"]>([]);
  const [stopped, setStopped] = useState<string | null>(null);
  const [ending, setEnding] = useState(false);
  // For the run, which outlives the renders it was started in.
  const queue = useRef<Array<Asked>>([]);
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

  const change = (next: Array<Asked>) => {
    queue.current = next;
    setWaiting(next);
  };

  const run = async () => {
    try {
      for (let next = queue.current.at(0); next; next = queue.current.at(0)) {
        change(queue.current.slice(1));
        const { id, boardNo, model } = next;
        current.current = id;
        try {
          setRunning(next);
          await fetch("/api/boards/[id]/review", {
            method: "POST",
            params: { id: String(id) },
            body: { model },
          });
          if (live.current) {
            await router.refresh();
          }
        } catch (error) {
          if (error instanceof FetchError && error.status === 429) {
            change([]);
            setStopped(errorText(error));
          } else {
            setFailed((f) => [...f, { boardNo, error: errorText(error) }]);
          }
        }
        setDone((n) => n + 1);
      }
    } finally {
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
    add(boards, model) {
      const fresh = boards.filter(
        (b) => b.id !== current.current && !queue.current.some((q) => q.id === b.id),
      );
      if (fresh.length === 0) {
        return;
      }
      setStopped(null);
      const idle = current.current === null && queue.current.length === 0;
      change([...queue.current, ...fresh.map((b) => ({ ...b, model }))]);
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
