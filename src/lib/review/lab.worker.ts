// The solver lab's Web Worker: the double dummy facts of a board, and the odds of one decision
// from the claims the page sends. Browser only.
import { Dds, loadDds } from "bridge-dds";
import type { Seat } from "../bridge";
import { parseContract, parsePlay, toSeatOrNull } from "../bridge";
import { analysePlay } from "./dd";
import type { Certainty, Info, ReviewBoard } from "./info";
import { buildInfo } from "./info";
import type { Odds } from "./odds";
import { analyseOdds } from "./odds";

export type LabRequest =
  | { id: number; op: "open"; board: ReviewBoard; hero: Seat }
  | {
      id: number;
      op: "odds";
      /** The board with the claims to use and, as its only view, the decision to solve. */
      info: Info;
      deals: number;
      confidence: Record<Certainty, number>;
    };

export type LabResponse =
  /** `info` is null when the board has no contract or no recorded play. */
  | { id: number; ok: true; op: "open"; info: Info | null }
  | { id: number; ok: true; op: "odds"; odds: Odds; ms: number }
  | { id: number; ok: false; error: string };

let ddsPromise: Promise<Dds> | null = null;
const getDds = () => (ddsPromise ??= loadDds().then((m) => new Dds(m)));

async function answer(req: LabRequest): Promise<LabResponse> {
  try {
    const dds = await getDds();
    if (req.op === "open") {
      const contract = parseContract(req.board.contract);
      const declarer = toSeatOrNull(req.board.declarer);
      const tricks = contract ? parsePlay(req.board.play, contract.strain) : [];
      const info =
        contract && declarer && tricks.length > 0
          ? buildInfo({
              board: req.board,
              hero: req.hero,
              cards: analysePlay(dds, {
                deal: req.board.deal,
                trump: contract.strain,
                declarer,
                tricks,
              }),
              read: [],
            })
          : null;
      return { id: req.id, ok: true, op: "open", info };
    }
    const start = performance.now();
    const [odds] = analyseOdds(dds, req.info, req.deals, req.confidence).values();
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
