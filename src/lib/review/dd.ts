// Double dummy facts about the cards of one board: what each card cost and what else was possible.
// The solver is passed in (solver.ts; bridge-dds itself in tests).
import type { Dds } from "bridge-dds";
import type { Card, Seat, Strain, Trick } from "../bridge";
import { nextSeat, parseDeal, sameSide, SEATS, SUITS } from "../bridge";

export type PlaySolver = Pick<Dds, "AnalysePlayPBN" | "SolveBoardPBN">;
/** What figures.ts needs besides. */
export type Solver = PlaySolver & Pick<Dds, "CalcDDTablePBN" | "DealerPar">;

export interface DdOption {
  card: string;
  /** Declarer's double dummy tricks for the whole deal once this card is played. */
  tricks: number;
}

export interface DdCard {
  /** 1-based position in the play. */
  n: number;
  /** 1-based trick. */
  trick: number;
  seat: Seat;
  card: string;
  /** Declarer's double dummy tricks before and after this card. */
  before: number;
  after: number;
  /** Tricks this card gave away, seen from the side that played it. */
  cost: number;
  /** The cards the player could have played. */
  legal: Array<string>;
  /** Every legal card with its outcome, best for the player first. Only for cards with a cost. */
  options: Array<DdOption>;
}

const RANKS = "23456789TJQKA";

export function analysePlay(
  solver: PlaySolver,
  a: { deal: string; trump: Strain; declarer: Seat; tricks: Array<Trick> },
): Array<DdCard> {
  const left = parseDeal(a.deal);
  const first = a.tricks[0]?.leader;
  if (!left || !first) {
    return [];
  }
  // Cards in the order they were played; a trick cut short by a claim ends at its first gap.
  const rows = a.tricks.map((t) => {
    const row: Array<{ seat: Seat; card: Card }> = [];
    for (let k = 0; k < 4; k++) {
      const seat = nextSeat(t.leader, k);
      const card = t.cards[seat];
      if (!card) {
        break;
      }
      row.push({ seat, card });
    }
    return row;
  });
  const played = rows.flatMap((r) => r.map((p) => p.card.suit + p.card.rank));
  const trump = a.trump === "NT" ? 4 : SUITS.indexOf(a.trump);
  const trace = solver.AnalysePlayPBN(
    {
      trump,
      first: SEATS.indexOf(first),
      currentTrickSuit: [0, 0, 0],
      currentTrickRank: [0, 0, 0],
      remainCards: a.deal,
    },
    { cards: played.join("") },
  ).tricks;
  // The solver stops after trick 12: the last trick is forced, so the count holds to the end.
  if (played.length > 48) {
    trace.push(...Array.from({ length: played.length + 1 - trace.length }, () => trace[48]));
  }

  const out: Array<DdCard> = [];
  let declarerWon = 0;
  rows.forEach((row, ti) => {
    const t = a.tricks[ti];
    row.forEach(({ seat, card }, k) => {
      const hand = left[seat];
      const led = row[0].card.suit;
      const suits = k > 0 && hand[led] !== "" ? [led] : SUITS;
      const before = trace[out.length];
      const after = trace[out.length + 1];
      const declaring = sameSide(seat, a.declarer);
      const cost = declaring ? before - after : after - before;
      const options: Array<DdOption> = [];
      if (cost > 0) {
        const inSuit = [0, 0, 0];
        const inRank = [0, 0, 0];
        row.slice(0, k).forEach((p, i) => {
          inSuit[i] = SUITS.indexOf(p.card.suit);
          inRank[i] = RANKS.indexOf(p.card.rank) + 2;
        });
        const solved = solver.SolveBoardPBN(
          {
            trump,
            first: SEATS.indexOf(t.leader),
            currentTrickSuit: inSuit,
            currentTrickRank: inRank,
            remainCards: `N:${SEATS.map((s) => SUITS.map((u) => left[s][u]).join(".")).join(" ")}`,
          },
          -1, // no target: find the maximum
          3, // every legal card with its score
          0,
        );
        // score = tricks the player's side still takes, this trick included.
        const remaining = 13 - ti;
        for (let j = 0; j < solved.cards; j++) {
          const tricks = declarerWon + (declaring ? solved.score[j] : remaining - solved.score[j]);
          const suit = SUITS[solved.suit[j]];
          options.push({ card: suit + RANKS[solved.rank[j] - 2], tricks });
          // `equals` holds the lower cards that are equivalent, one bit per rank.
          for (let r = 2; r <= 14; r++) {
            if (solved.equals[j] & (1 << r)) {
              options.push({ card: suit + RANKS[r - 2], tricks });
            }
          }
        }
        options.sort((x, y) => (declaring ? y.tricks - x.tricks : x.tricks - y.tricks));
      }
      out.push({
        n: out.length + 1,
        trick: ti + 1,
        seat,
        card: card.suit + card.rank,
        before,
        after,
        cost,
        legal: suits.flatMap((s) => hand[s].split("").map((r) => s + r)),
        options,
      });
      hand[card.suit] = hand[card.suit].replace(card.rank, "");
    });
    if (t.winner && sameSide(t.winner, a.declarer)) {
      declarerWon++;
    }
  });
  return out;
}
