// Numbers for a call: where the auction ended is set against where another call would have ended
// it. Deals are drawn that agree with the user's hand and what the auction had shown by that call,
// and each final contract is played out double dummy on them. How the hidden cards really lay is
// never used. The solver is passed in, so this runs in the browser worker and in tests.
import type { Contract, Seat } from "../bridge";
import { contractText, nextSeat, parseContract, sameSide, SEATS, SUITS } from "../bridge";
import type { Scored } from "../score";
import { against, contractScore, isVulnerable } from "../score";
import type { PlaySolver } from "./dd";
import type { Alternative, Certainty, Hand, Info } from "./info";
import { CONFIDENCE } from "./info";
import { ORDER } from "./leads";
import { drawer, hash, leaderTricks, meanOf, mulberry } from "./odds";

interface SimContract {
  contract: string;
  declarer: Seat;
  /** How often it makes, and declarer's tricks and the user's side's score on average. */
  make: number;
  tricks: number;
  score: number;
}

interface Line {
  bid: string;
  contract: string;
  declarer: Seat;
  parsed: Contract;
}

/** The contract the auction reached against the contracts another call would have led to. */
export interface Sim {
  /** The user's call the alternatives are to. */
  call: number;
  deals: number;
  /** Of those, drawn from the user's hand alone because the claims could not be met together. */
  loose: number;
  unit: Scored;
  played: SimContract;
  options: Array<
    SimContract & {
      /** The call the user could have made instead. */
      bid: string;
      /**
       * What the user's side gains on average with it against the contract reached, deal by deal
       * (negative: it does worse), and the part of that which is clear of the sampling error.
       */
      gain: number;
      sure: number;
    }
  >;
}

/**
 * The contract reached and each alternative to the user's call `call`, over deals drawn to fit
 * the user's hand and the claims the calls before it made. Null when there is nothing to compare.
 */
export function simulate(
  solver: PlaySolver,
  info: Info,
  a: { call: number; options: Array<Pick<Alternative, "bid" | "contract" | "declarer">> },
  unit: Scored,
  deals = 100,
  confidence: Record<Certainty, number> = CONFIDENCE,
): Sim | null {
  // The contract reached first, then each different contract an alternative leads to.
  const lines: Array<Line> = [
    {
      bid: "",
      contract: contractText(info.contract),
      declarer: info.declarer,
      parsed: info.contract,
    },
  ];
  for (const o of a.options) {
    const parsed = parseContract(o.contract);
    const contract = parsed && contractText(parsed);
    if (
      parsed &&
      contract &&
      !lines.some((l) => l.contract === contract && l.declarer === o.declarer)
    ) {
      lines.push({ bid: o.bid, contract, declarer: o.declarer, parsed });
    }
  }
  if (lines.length < 2) {
    return null;
  }

  const mine = new Set(SUITS.flatMap((u) => info.mine[u].split("").map((r) => u + r)));
  const others = SEATS.filter((s) => s !== info.hero);
  const { drawn, loose } = drawer(
    {
      unseen: SUITS.flatMap((u) => ORDER.split("").map((r) => u + r)).filter((c) => !mine.has(c)),
      hidden: others.map((seat) => ({ seat, left: 13, played: [], out: [] })),
      // What the calls before this one had shown about the other three hands.
      claims: info.claims.flatMap((c) => (c.phase === "auction" && c.n < a.call ? [c.id] : [])),
    },
    info.claims,
    confidence,
    mulberry(hash(`${info.key}@${a.call}`)),
  )(deals);

  // Per line: declarer's tricks and the user's side's score on each deal.
  const results: Array<{ tricks: Array<number>; scores: Array<number> }> = lines.map(() => ({
    tricks: [],
    scores: [],
  }));
  for (const hands of drawn) {
    const all: Record<Seat, Hand> = { N: info.mine, E: info.mine, S: info.mine, W: info.mine };
    others.forEach((seat, i) => {
      all[seat] = hands[i].left;
    });
    // Contracts in the same strain from the same side of the table share their tricks.
    const solved = new Map<string, number>();
    lines.forEach((line, i) => {
      const { parsed } = line;
      const key = parsed.strain + line.declarer;
      const tricks =
        solved.get(key) ??
        13 -
          leaderTricks(
            solver,
            parsed.strain === "NT" ? null : parsed.strain,
            nextSeat(line.declarer),
            all,
          );
      solved.set(key, tricks);
      const score = contractScore(parsed, isVulnerable(info.vulnerable, line.declarer), tricks);
      results[i].tricks.push(tricks);
      results[i].scores.push(sameSide(line.declarer, info.hero) ? score : -score);
    });
  }

  const n = drawn.length;
  const summary = (i: number): SimContract => ({
    contract: lines[i].contract,
    declarer: lines[i].declarer,
    make: results[i].tricks.filter((t) => t >= lines[i].parsed.level + 6).length / n,
    tricks: meanOf(results[i].tricks).mean,
    score: meanOf(results[i].scores).mean,
  });
  return {
    call: a.call,
    deals: n,
    loose,
    unit,
    played: summary(0),
    options: lines.slice(1).map((line, k) => {
      const { mean, error } = meanOf(
        results[k + 1].scores.map((s, d) => against(unit, s, results[0].scores[d])),
      );
      const clear = Math.max(0, Math.abs(mean) - 2 * error);
      return {
        ...summary(k + 1),
        bid: line.bid,
        gain: mean,
        sure: mean < 0 && clear > 0 ? -clear : clear,
      };
    }),
  };
}
