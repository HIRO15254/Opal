// The page's side of the review worker. One worker serves a board for as long as it is needed,
// so the solver loads once. Browser only: start it from an effect or a handler.
import type { Seat } from "../bridge";
import type { Certainty, Info, ReadCard, ReviewBoard } from "./info";
import type { LabRequest, LabResponse } from "./lab.worker";
import type { Odds } from "./odds";

type Done = Extract<LabResponse, { ok: true }>;

export interface Lab {
  /**
   * The board as the user saw it, with the claims `read` makes about its auction; null when it
   * has no contract or no auction.
   */
  open(board: ReviewBoard, hero: Seat, read: Array<ReadCard>): Promise<Info | null>;
  /** The odds of the only view of `info`, from the claims of `info`. */
  odds(
    info: Info,
    deals: number,
    confidence: Record<Certainty, number>,
  ): Promise<{ odds: Odds; ms: number }>;
  close(): void;
}

export function startLab(): Lab {
  const worker = new Worker(new URL("./lab.worker.ts", import.meta.url), { type: "module" });
  const waiting = new Map<number, { resolve: (r: Done) => void; reject: (e: Error) => void }>();
  let seq = 0;
  worker.onmessage = (e: MessageEvent<LabResponse>) => {
    const w = waiting.get(e.data.id);
    waiting.delete(e.data.id);
    if (e.data.ok) {
      w?.resolve(e.data);
    } else {
      w?.reject(new Error(e.data.error));
    }
  };
  worker.onerror = (e) => {
    for (const w of waiting.values()) {
      w.reject(new Error(e.message || "Solver failed to load"));
    }
    waiting.clear();
  };
  const call = (request: LabRequest) =>
    new Promise<Done>((resolve, reject) => {
      waiting.set(request.id, { resolve, reject });
      worker.postMessage(request);
    });
  return {
    async open(b, hero, read) {
      // Only the columns the review reads: a `boards` row carries much more.
      const board = {
        boardNo: b.boardNo,
        vulnerable: b.vulnerable,
        deal: b.deal,
        declarer: b.declarer,
        contract: b.contract,
        auction: b.auction,
        play: b.play,
      };
      const r = await call({ id: ++seq, op: "open", board, hero, read });
      return r.op === "open" ? r.info : null;
    },
    async odds(info, deals, confidence) {
      const r = await call({ id: ++seq, op: "odds", info, deals, confidence });
      if (r.op !== "odds") {
        throw new Error("Unexpected solver reply");
      }
      return { odds: r.odds, ms: r.ms };
    },
    close: () => worker.terminate(),
  };
}
