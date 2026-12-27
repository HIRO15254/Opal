// Numbers for a call of the user: how the board goes on average after it and after the other calls
// that come into question. Deals are drawn that agree with the user's hand and with what the calls
// before had shown; on each of them the auction goes on to its end by the systems (system.ts), all
// four hands bidding their own cards, and the contract reached is played out double dummy. How the
// hidden cards really lay is never used. The solver is passed in.
import type { End, Said, Seat } from "../bridge";
import { contractText, endOf, nextSeat, sameSide, SEATS, SUITS } from "../bridge";
import type { Counted, Scored } from "../score";
import { against, contractScore, COUNTED_IN, isVulnerable } from "../score";
import type { PlaySolver } from "./dd";
import { drawer } from "./draw";
import { isRuled } from "./duty";
import type { Table } from "./field";
import { fieldAround, matchpoints, tricksAround } from "./field";
import type { Certainty, Claim, Hand, Info } from "./info";
import { CONFIDENCE, fits } from "./info";
import { ORDER } from "./leads";
import type { Pause } from "./odds";
import { hash, mulberry } from "./odds";
import type { Mean } from "./sample";
import { meanOf, pointLikeness, sampler } from "./sample";
import type { Option } from "./system";
import { chooseCall, menuAt } from "./system";

/** Deals drawn for a call, and how many calls are set against the user's. */
const DEALS = 120;
const OTHERS = 2;
// Deals whose tricks are estimated, for each one solved.
const POOL = 8;
// Deals this part of the usual distance apart in an expected gain are taken as alike.
const ALIKE = 0.2;
// An auction the systems do not bring to an end is cut off here.
const LONGEST = 40;

interface SimContract {
  /** The contract the auctions most often end in: "4HX", or "Pass" when passed out. */
  contract: string;
  declarer: Seat;
  /** How often they do. Reviews from before the auctions were bid on lack it. */
  share?: number;
  /** How often it makes, and declarer's tricks in it. */
  make: number;
  tricks: number;
  /** The user's side's score on average, whatever the contract. */
  score: number;
}

/** The user's call against the others that come into question. */
export interface Sim {
  /** The user's call the others are set against. */
  call: number;
  deals: number;
  /** Of those, drawn from the user's hand alone because the claims could not be met together. */
  loose: number;
  /** What the gains count: as a board is scored in reviews from before there was a field. */
  unit: Counted | Scored;
  played: SimContract;
  options: Array<
    SimContract & {
      /** The call the user could have made instead. */
      bid: string;
      /**
       * What the user's side gains on average with it against the call made, deal by deal
       * (negative: it does worse), and the part of that which is clear of the sampling error.
       */
      gain: number;
      sure: number;
    }
  >;
}

/** What the system says of a call of the user, before any numbers. */
export interface Choice {
  menu: Array<Option>;
  /** The call it has the hand make; null when no rule fits the hand. */
  want: Option | null;
  /** The other calls the hand could make, likeliest first. */
  others: Array<string>;
  /** The system card itself has the hand make the call: nothing is left to compare. */
  settled: boolean;
}

export function choiceAt(info: Pick<Info, "calls" | "hero" | "mine">, n: number): Choice {
  const { calls, hero, mine } = info;
  const { text } = calls[n - 1];
  const menu = menuAt(calls.slice(0, n - 1), hero, hero);
  const want = chooseCall(menu, mine);
  const suits = menu.filter((o) => fits(mine, o.shows) && (o.when?.(mine) ?? true));
  const others = [...new Set([want, ...suits].flatMap((o) => o?.call ?? []))]
    .filter((x) => x !== text)
    .slice(0, OTHERS);
  const settled = others.length === 0 || (want?.call === text && isRuled(want));
  return { menu, want, others, settled };
}

/** Bids on from `said` by the system, every seat with the hand given. */
function playOut(said: Array<Said>, hero: Seat, hands: Record<Seat, Hand>): Array<Said> {
  const calls = [...said];
  while (calls.length < LONGEST) {
    if (calls.length > 3 && calls.slice(-3).every((c) => c.text === "Pass")) {
      break;
    }
    const seat = nextSeat(calls.at(-1)?.seat ?? hero);
    const call = chooseCall(menuAt(calls, seat, hero), hands[seat]);
    calls.push({ seat, text: call?.call ?? "Pass" });
  }
  return calls;
}

/** A point of an auction where the user is to call, as far as they know. */
export interface Spot {
  hero: Seat;
  /** The user's hand. */
  mine: Hand;
  vulnerable: string;
  /** Seeds the drawing of deals, so that the numbers repeat. */
  key: string;
  /** The calls before. */
  before: Array<Said>;
  claims: Array<Claim>;
}

/** Calls set side by side on the same deals: where each leads, and its score on every deal. */
export interface Run {
  deals: number;
  loose: number;
  bids: Array<string>;
  ends: Array<SimContract>;
  unit: Counted;
  /**
   * What came of each call, by deal: the user's side's score at IMPs, and at matchpoints the share
   * it gets of them where the other tables are spread over the contracts of all the calls.
   */
  results: Array<Array<number>>;
  /** What the first result gains against the second. */
  gain: (first: number, second: number) => number;
  /** The mean of such values, corrected for the luck of the draw. */
  mean: Mean;
}

/** Declarer's tricks and the user's side's score in a contract, before it is solved. */
interface Likely {
  /** The strain and declarer: contracts that share them share their tricks. */
  same: string;
  tricks: number;
  /** By declarer's tricks. */
  scores: Array<number>;
}

// Contracts in the same strain from the same side of the table share their tricks.
const sameOf = ({ contract, declarer }: End) => contract.strain + declarer;
const playAt = ({ contract, declarer }: End, hands: Record<Seat, Hand>) => ({
  trump: contract.strain === "NT" ? null : contract.strain,
  leader: nextSeat(declarer),
  hands,
});

/** What the first contract may be expected to gain against the second. */
function likelyGain(a: Likely | null, b: Likely | null, unit: Scored) {
  const chances = (c: Likely | null) => {
    if (!c) {
      return [{ score: 0, weight: 1 }];
    }
    return tricksAround(c.tricks).map(({ tricks, weight }) => ({
      score: c.scores[tricks],
      weight,
    }));
  };
  const [xs, ys] = [chances(a), chances(b)];
  let gain = 0;
  let whole = 0;
  xs.forEach((x, i) => {
    for (const y of a && a.same === b?.same ? [ys[i]] : ys) {
      const weight = x.weight * y.weight;
      gain += weight * against(unit, x.score, y.score);
      whole += weight;
    }
  });
  return gain / whole;
}

const minus = (first: number, second: number) => first - second;
const gainAtImps = (first: number, second: number) => against("imp", first, second);

export async function playCalls(
  solver: PlaySolver,
  spot: Spot,
  bids: Array<string>,
  unit: Scored,
  deals = DEALS,
  confidence: Record<Certainty, number> = CONFIDENCE,
  pause?: Pause,
): Promise<Run> {
  const { hero, before } = spot;
  const n = before.length + 1;
  const mine = new Set(SUITS.flatMap((u) => spot.mine[u].split("").map((r) => u + r)));
  const others = SEATS.filter((s) => s !== hero);
  const { more, handsOf } = drawer(
    {
      unseen: SUITS.flatMap((u) => ORDER.split("").map((r) => u + r)).filter((c) => !mine.has(c)),
      hidden: others.map((seat) => ({ seat, left: 13, played: [], out: [] })),
      claims: spot.claims.flatMap((c) => (c.phase === "auction" && c.n < n ? [c.id] : [])),
    },
    spot.claims,
    confidence,
    mulberry(hash(`${spot.key}@${n}`)),
  );
  // The first deals are solved. The others are only bid and their tricks estimated: how far the
  // estimates of the solved ones lie from those of all is what chance has given them.
  // Deals that do not keep to the claims say nothing about those that do.
  const drawn = more(deals);
  const rest = more(deals * (POOL - 1));
  const loose = drawn.filter((d) => d.loose).length;
  const kept = loose === 0 && !rest.some((d) => d.loose);
  if (kept) {
    drawn.push(...rest);
  }

  const results = bids.map(() => ({
    /** How many of all the auctions end in a contract. */
    reached: new Map<string, number>(),
    scores: [] as Array<number>,
    ends: [] as Array<{ text: string; end: End | null; tricks: number }>,
  }));
  // Declarer's tricks on the last deal with the same strain and declarer.
  const lately = new Map<string, number>();
  const tables = new Map<string, Array<number>>();
  const scoresOf = ({ contract, declarer }: End) => {
    const text = contractText(contract) + declarer;
    const known = tables.get(text);
    if (known) {
      return known;
    }
    const sign = sameSide(declarer, hero) ? 1 : -1;
    const scores = Array.from(
      { length: 14 },
      (_, tricks) =>
        sign * contractScore(contract, isVulnerable(spot.vulnerable, declarer), tricks),
    );
    tables.set(text, scores);
    return scores;
  };
  const played: Array<{ hands: Record<Seat, Hand>; ends: Array<End | null> }> = [];
  /** By deal, what each call may be expected to gain against each before it. */
  const likely: Array<Array<number>> = [];
  for (const deal of drawn) {
    await pause?.();
    const hands: Record<Seat, Hand> = { N: spot.mine, E: spot.mine, S: spot.mine, W: spot.mine };
    handsOf(deal).forEach((h, i) => {
      hands[others[i]] = h.left;
    });
    const ends = bids.map((bid) =>
      endOf(playOut([...before, { seat: hero, text: bid }], hero, hands)),
    );
    played.push({ hands, ends });
    ends.forEach((end, i) => {
      const { reached } = results[i];
      const text = end ? contractText(end.contract) + end.declarer : "";
      reached.set(text, (reached.get(text) ?? 0) + 1);
    });
    const about = new Map<string, number>();
    const guesses = ends.map((end): Likely | null => {
      if (!end) {
        return null;
      }
      const same = sameOf(end);
      const tricks = about.get(same) ?? 13 - solver.leaderEstimate(playAt(end, hands));
      about.set(same, tricks);
      return { same, tricks, scores: scoresOf(end) };
    });
    likely.push(guesses.flatMap((x, i) => guesses.slice(0, i).map((y) => likelyGain(x, y, unit))));
  }
  // How alike two deals are goes by what the calls may be expected to gain on them.
  const scales = likely[0].map((_, k) => {
    const mean = likely.reduce((sum, x) => sum + x[k], 0) / likely.length;
    const spread = likely.reduce((sum, x) => sum + (x[k] - mean) ** 2, 0) / likely.length;
    return spread > 0 ? ALIKE / Math.sqrt(spread) : 0;
  });
  const sample = sampler(pointLikeness(), likely.length);
  sample.add(likely.map((x) => x.map((gain, k) => gain * scales[k])));
  sample.takeFirst(deals);
  for (const { hands, ends } of played.slice(0, deals)) {
    await pause?.();
    const took = new Map<string, number>();
    ends.forEach((end, i) => {
      if (!end) {
        results[i].scores.push(0);
        results[i].ends.push({ text: "", end, tricks: 0 });
        return;
      }
      const same = sameOf(end);
      const tricks =
        took.get(same) ??
        13 - solver.leaderTricks(playAt(end, hands), 13 - (lately.get(same) ?? 7));
      took.set(same, tricks);
      lately.set(same, tricks);
      results[i].scores.push(scoresOf(end)[tricks]);
      results[i].ends.push({ text: contractText(end.contract) + end.declarer, end, tricks });
    });
  }

  // The contract an auction most often ends in stands for it.
  const summary = ({ reached, ends, scores }: (typeof results)[number]): SimContract => {
    const often = (e: { text: string }) => reached.get(e.text) ?? 0;
    const most = ends.reduce((x, y) => (often(y) > often(x) ? y : x));
    const same = ends.filter((e) => e.text === most.text);
    const { end } = most;
    return {
      contract: end ? contractText(end.contract) : "Pass",
      declarer: end?.declarer ?? hero,
      share: often(most) / drawn.length,
      make: end ? same.filter((e) => e.tricks >= end.contract.level + 6).length / same.length : 0,
      tricks: meanOf(same.map((e) => e.tricks)).mean,
      score: meanOf(scores).mean,
    };
  };
  const counted = COUNTED_IN[unit];
  const fields = Array.from({ length: counted === "pct" ? deals : 0 }, (_, d) =>
    results.flatMap(({ ends }): Array<Table> => {
      const { end, tricks } = ends[d];
      return end
        ? fieldAround(end.contract.strain, tricks).map((share, t) => ({
            score: scoresOf(end)[t],
            share: share / bids.length,
          }))
        : [{ score: 0, share: 1 / bids.length }];
    }),
  );
  return {
    deals,
    loose,
    bids,
    ends: results.map(summary),
    unit: counted,
    results: results.map(({ scores }) =>
      counted === "pct" ? scores.map((score, d) => matchpoints(score, fields[d])) : scores,
    ),
    gain: counted === "pct" ? minus : gainAtImps,
    mean: kept ? sample.mean() : meanOf,
  };
}

/** One of the calls of a run as the user's, against the others. */
export function simOf(run: Run, i: number, call: number): Sim {
  return {
    call,
    deals: run.deals,
    loose: run.loose,
    unit: run.unit,
    played: run.ends[i],
    options: run.bids.flatMap((bid, k) => {
      if (k === i) {
        return [];
      }
      const { mean, error } = run.mean(
        run.results[k].map((x, d) => run.gain(x, run.results[i][d])),
      );
      const clear = Math.max(0, Math.abs(mean) - 2 * error);
      return [{ ...run.ends[k], bid, gain: mean, sure: mean < 0 && clear > 0 ? -clear : clear }];
    }),
  };
}

/**
 * The user's call `n` against the others, on the same deals: where the auctions end and what that
 * scores for the user's side. Null when there is nothing to compare.
 */
export async function simulateCall(
  solver: PlaySolver,
  info: Info,
  n: number,
  unit: Scored,
  deals?: number,
  confidence?: Record<Certainty, number>,
  pause?: Pause,
): Promise<Sim | null> {
  const choice = choiceAt(info, n);
  if (choice.settled) {
    return null;
  }
  const run = await playCalls(
    solver,
    {
      hero: info.hero,
      mine: info.mine,
      vulnerable: info.vulnerable,
      key: info.key,
      before: info.calls.slice(0, n - 1),
      claims: info.claims,
    },
    [info.calls[n - 1].text, ...choice.others],
    unit,
    deals,
    confidence,
    pause,
  );
  return simOf(run, 0, n);
}
