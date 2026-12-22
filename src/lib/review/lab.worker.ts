// The review's Web Worker: the double dummy facts of a board, and the odds of one decision from
// the claims the page sends. Used by the board review and the solver lab. Browser only.
import { Dds, loadDds } from "bridge-dds";
import type { Seat } from "../bridge";
import { parseContract, parsePlay, toSeatOrNull } from "../bridge";
import { analysePlay } from "./dd";
import type { Scored } from "../score";
import type { Alternative, Certainty, Info, ReadCard, ReviewBoard } from "./info";
import { buildInfo } from "./info";
import type { Odds } from "./odds";
import { analyseOdds } from "./odds";
import type { Sim } from "./sim";
import { simulate } from "./sim";

/** What the odds and the simulations are drawn and counted with. */
export interface Drawing {
  /** The board's scoring. */
  unit: Scored;
  deals: number;
  confidence: Record<Certainty, number>;
}

export type LabRequest =
  | { id: number; op: "open"; board: ReviewBoard; hero: Seat; read: Array<ReadCard> }
  | {
      id: number;
      op: "odds";
      /** The board with the claims to use and, as its only view, the decision to solve. */
      info: Info;
      drawing: Drawing;
    }
  | {
      id: number;
      op: "sim";
      info: Info;
      /** The user's call and the contracts another call there would have led to. */
      call: number;
      options: Array<Alternative>;
      drawing: Drawing;
    };

export type LabResponse =
  /** `info` is null when the board has no contract or no auction. */
  | { id: number; ok: true; op: "open"; info: Info | null }
  | { id: number; ok: true; op: "odds"; odds: Odds; ms: number }
  /** `sim` is null when no alternative differs from the contract reached. */
  | { id: number; ok: true; op: "sim"; sim: Sim | null }
  | { id: number; ok: false; error: string };

let ddsPromise: Promise<Dds> | null = null;
const getDds = () => (ddsPromise ??= loadDds().then((m) => new Dds(m)));

async function answer(req: LabRequest): Promise<LabResponse> {
  try {
    const dds = await getDds();
    if (req.op === "open") {
      const { board } = req;
      const contract = parseContract(board.contract);
      const declarer = toSeatOrNull(board.declarer);
      // Without a recorded play there are no cards: the board has its auction only.
      const cards =
        contract && declarer
          ? analysePlay(dds, {
              deal: board.deal,
              trump: contract.strain,
              declarer,
              tricks: parsePlay(board.play, contract.strain),
            })
          : [];
      const info = buildInfo({ board, hero: req.hero, cards, read: req.read });
      return { id: req.id, ok: true, op: "open", info };
    }
    const { unit, deals, confidence } = req.drawing;
    if (req.op === "sim") {
      const sim = simulate(dds, req.info, req, unit, deals, confidence);
      return { id: req.id, ok: true, op: "sim", sim };
    }
    const start = performance.now();
    const [odds] = analyseOdds(dds, req.info, unit, deals, confidence).values();
    return odds
      ? { id: req.id, ok: true, op: "odds", odds, ms: performance.now() - start }
      : { id: req.id, ok: false, error: "No decision to solve" };
  } catch (error) {
    return { id: req.id, ok: false, error: error instanceof Error ? error.message : String(error) };
  }
}

// In a dedicated worker, the global postMessage sends the result back to the page.
addEventListener("message", (e: MessageEvent<LabRequest>) => {
  void answer(e.data).then((r) => postMessage(r, {}));
});
