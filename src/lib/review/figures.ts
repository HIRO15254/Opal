// The figures the board page shows beside the review: how the hidden hands probably looked at every
// moment, and the deal double dummy. They judge nothing, so a board has them without a contract or
// an auction too. Computed once, by the queue (backlog.ts). Pure; the solver is passed in.
import type { Strain } from "../bridge";
import { SEATS, SUITS, toSeat } from "../bridge";
import type { Replay } from "../replay";
import { buildReplay } from "../replay";
import type { Solver } from "./dd";
import type { Guesses } from "./guess";
import { guessBoard } from "./guess";
import type { Claim, ReviewBoard } from "./info";

/** Raised whenever the figures come out differently: every board has them computed again. */
export const FIGURES = 1;

export interface DoubleDummy {
  /** Tricks by strain then declarer: table.NT.N */
  table: Record<string, Record<string, number>>;
  par: { score: number; contracts: Array<string> };
  /** Declarer's tricks before each card (index 0 = before the lead); null without a play. */
  playTricks: Array<number> | null;
}

export interface Figures {
  double: DoubleDummy;
  guesses: Guesses;
}

const STRAINS: ReadonlyArray<Strain> = [...SUITS, "NT"];
// As DDS numbers them.
const VULNERABLE = new Map([
  ["Both", 1],
  ["All", 1],
  ["NS", 2],
  ["EW", 3],
]);

function doubleDummy(
  solver: Solver,
  r: Replay,
  b: { deal: string; vulnerable: string; dealer: string },
): DoubleDummy {
  const found = solver.CalcDDTablePBN({ cards: b.deal });
  const par = solver.DealerPar(
    found,
    SEATS.indexOf(toSeat(b.dealer, "N")),
    VULNERABLE.get(b.vulnerable) ?? 0,
  );
  const cards = r.moments.flatMap((m) => (m.kind === "card" ? [m] : []));
  return {
    table: Object.fromEntries(
      STRAINS.map((s, i) => [
        s,
        Object.fromEntries(SEATS.map((seat, j) => [seat, found.resTable[i][j]])),
      ]),
    ),
    par: { score: par.score, contracts: par.contracts },
    playTricks:
      r.contract && cards.length > 0
        ? solver.AnalysePlayPBN(
            {
              trump: STRAINS.indexOf(r.contract.strain),
              first: SEATS.indexOf(cards[0].seat),
              currentTrickSuit: [0, 0, 0],
              currentTrickRank: [0, 0, 0],
              remainCards: b.deal,
            },
            { cards: cards.map((c) => c.card).join("") },
          ).tricks
        : null,
  };
}

/** Null when the hands cannot be read. `claims`: what the bidding and the play showed. */
export function figuresOf(
  solver: Solver,
  board: ReviewBoard & { dealer: string },
  heroSeat: string,
  claims: Array<Claim>,
): Figures | null {
  const r = buildReplay(board, toSeat(heroSeat, "S"));
  return r && { double: doubleDummy(solver, r, board), guesses: guessBoard(r, claims, board.deal) };
}
