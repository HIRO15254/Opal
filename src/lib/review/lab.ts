// The page's side of the review worker. One worker serves a board for as long as it is needed,
// so the solver loads once. Browser only: start it from an effect or a handler.
import type { Seat } from "../bridge";
import type { Scored } from "../score";
import type { Alternative, Claim, Info, ReadCard, ReviewBoard, Shows } from "./info";
import type { Drawing, LabRequest, LabResponse } from "./lab.worker";
import type { Odds } from "./odds";
import type { Sim } from "./sim";

/** Deals drawn for each decision, how often each kind of claim holds, and the verdict bands. */
export interface LabSettings {
  deals: number;
  agreed: number;
  inferred: number;
  fine: number;
  mistake: number;
  /** What the bands count. Settings kept before the scoring was used lack it: tricks. */
  unit?: Scored;
}

/** The odds of one decision as last solved. */
export interface LabResult {
  /** The card number of the decision. */
  n: number;
  odds: Odds;
  /** Solving time; null for the odds the review was written from. */
  ms: number | null;
}

/** What the solver lab keeps of a board between visits. */
export interface SavedLab {
  /** The board's claims as switched on or off and weighed, by id. */
  switched: Array<{ id: string; on: boolean; certainty: Claim["certainty"] }>;
  /** Claims added by hand. */
  added: Array<{
    id: string;
    seat: Seat;
    shows: Pick<Shows, "hcp" | "length" | "balanced">;
    certainty: Claim["certainty"];
    on: boolean;
  }>;
  settings: LabSettings;
  results: Array<LabResult>;
}
type Done = Extract<LabResponse, { ok: true }>;

export interface Lab {
  /**
   * The board as the user saw it, with the claims `read` makes about its auction; null when it
   * has no contract or no auction.
   */
  open(board: ReviewBoard, hero: Seat, read: Array<ReadCard>): Promise<Info | null>;
  /** The odds of the only view of `info`, from the claims of `info`. */
  odds(info: Info, drawing: Drawing): Promise<{ odds: Odds; ms: number }>;
  /**
   * The contract reached against the contracts that `options`, alternatives to the user's call
   * `call`, lead to; null when none of them differs from it.
   */
  sim(info: Info, call: number, options: Array<Alternative>, drawing: Drawing): Promise<Sim | null>;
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
      w.reject(new Error(e.message || "ソルバーを読み込めませんでした"));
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
    async odds(info, drawing) {
      const r = await call({ id: ++seq, op: "odds", info, drawing });
      if (r.op !== "odds") {
        throw new Error("ソルバーから想定外の応答がありました");
      }
      return { odds: r.odds, ms: r.ms };
    },
    async sim(info, n, options, drawing) {
      const r = await call({ id: ++seq, op: "sim", info, call: n, options, drawing });
      if (r.op !== "sim") {
        throw new Error("ソルバーから想定外の応答がありました");
      }
      return r.sim;
    },
    close: () => worker.terminate(),
  };
}
