// Numbers for a call of the user: how the board goes on average after it and after the other calls
// that come into question. Deals are drawn that agree with the user's hand and with what the calls
// before had shown; on each of them the auction goes on to its end by the systems (system.ts), all
// four hands bidding their own cards, and the contract reached is played out double dummy. How the
// hidden cards really lay is never used. The solver is passed in.
import type { Contract, Seat } from "../bridge";
import { contractText, nextSeat, parseContract, sameSide, SEATS, SUITS } from "../bridge";
import type { Scored } from "../score";
import { against, contractScore, isVulnerable } from "../score";
import type { PlaySolver } from "./dd";
import { isRuled } from "./duty";
import type { Certainty, Claim, Hand, Info } from "./info";
import { CONFIDENCE, fits } from "./info";
import { ORDER } from "./leads";
import type { Pause } from "./odds";
import { drawer, hash, leaderTricks, meanOf, mulberry } from "./odds";
import type { Option } from "./system";
import { chooseCall, menuAt } from "./system";

/** Deals drawn for a call, and how many calls are set against the user's. */
const DEALS = 80;
const OTHERS = 2;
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
  unit: Scored;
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

export interface Said {
  seat: Seat;
  text: string;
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

/** Where an auction ended; null when everybody passed. */
export interface End {
  contract: Contract;
  declarer: Seat;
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

export function endOf(calls: Array<Said>): End | null {
  const at = calls.findIndex((_, i) => !calls.slice(i).some((c) => parseContract(c.text)));
  const last = calls.at(at - 1);
  const bid = at > 0 && last ? parseContract(last.text) : null;
  if (!bid || !last) {
    return null;
  }
  const doubled = calls
    .slice(at)
    .filter((c) => c.text !== "Pass")
    .at(-1)?.text;
  const declarer = calls.find(
    (c) => sameSide(c.seat, last.seat) && parseContract(c.text)?.strain === bid.strain,
  );
  return {
    contract: { ...bid, doubled: doubled === "X" || doubled === "XX" ? doubled : "" },
    declarer: declarer?.seat ?? last.seat,
  };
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
  /** The user's side's scores: per call, by deal. */
  scores: Array<Array<number>>;
}

export async function playCalls(
  solver: PlaySolver,
  spot: Spot,
  bids: Array<string>,
  deals = DEALS,
  confidence: Record<Certainty, number> = CONFIDENCE,
  pause?: Pause,
): Promise<Run> {
  const { hero, before } = spot;
  const n = before.length + 1;
  const mine = new Set(SUITS.flatMap((u) => spot.mine[u].split("").map((r) => u + r)));
  const others = SEATS.filter((s) => s !== hero);
  const { drawn, loose } = drawer(
    {
      unseen: SUITS.flatMap((u) => ORDER.split("").map((r) => u + r)).filter((c) => !mine.has(c)),
      hidden: others.map((seat) => ({ seat, left: 13, played: [], out: [] })),
      claims: spot.claims.flatMap((c) => (c.phase === "auction" && c.n < n ? [c.id] : [])),
    },
    spot.claims,
    confidence,
    mulberry(hash(`${spot.key}@${n}`)),
  )(deals);

  const results = bids.map(() => ({
    scores: [] as Array<number>,
    ends: [] as Array<{ text: string; end: End | null; tricks: number }>,
  }));
  for (const hands of drawn) {
    await pause?.();
    const all: Record<Seat, Hand> = { N: spot.mine, E: spot.mine, S: spot.mine, W: spot.mine };
    others.forEach((seat, i) => {
      all[seat] = hands[i].left;
    });
    // Contracts in the same strain from the same side of the table share their tricks.
    const solved = new Map<string, number>();
    bids.forEach((bid, i) => {
      const end = endOf(playOut([...before, { seat: hero, text: bid }], hero, all));
      if (!end) {
        results[i].scores.push(0);
        results[i].ends.push({ text: "", end, tricks: 0 });
        return;
      }
      const { contract, declarer } = end;
      const key = contract.strain + declarer;
      const tricks =
        solved.get(key) ??
        13 -
          leaderTricks(
            solver,
            contract.strain === "NT" ? null : contract.strain,
            nextSeat(declarer),
            all,
          );
      solved.set(key, tricks);
      const score = contractScore(contract, isVulnerable(spot.vulnerable, declarer), tricks);
      results[i].scores.push(sameSide(declarer, hero) ? score : -score);
      results[i].ends.push({ text: contractText(contract) + declarer, end, tricks });
    });
  }

  // The contract an auction most often ends in stands for it.
  const summary = ({ ends, scores }: (typeof results)[number]): SimContract => {
    const counts = new Map<string, number>();
    for (const e of ends) {
      counts.set(e.text, (counts.get(e.text) ?? 0) + 1);
    }
    const [most, count] = [...counts].reduce((x, y) => (y[1] > x[1] ? y : x));
    const same = ends.filter((e) => e.text === most);
    const end = same[0].end;
    return {
      contract: end ? contractText(end.contract) : "Pass",
      declarer: end?.declarer ?? hero,
      share: count / ends.length,
      make: end ? same.filter((e) => e.tricks >= end.contract.level + 6).length / count : 0,
      tricks: meanOf(same.map((e) => e.tricks)).mean,
      score: meanOf(scores).mean,
    };
  };
  return {
    deals: drawn.length,
    loose,
    bids,
    ends: results.map(summary),
    scores: results.map((r) => r.scores),
  };
}

/** One of the calls of a run as the user's, against the others. */
export function simOf(run: Run, i: number, call: number, unit: Scored): Sim {
  return {
    call,
    deals: run.deals,
    loose: run.loose,
    unit,
    played: run.ends[i],
    options: run.bids.flatMap((bid, k) => {
      if (k === i) {
        return [];
      }
      const { mean, error } = meanOf(
        run.scores[k].map((s, d) => against(unit, s, run.scores[i][d])),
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
    deals,
    confidence,
    pause,
  );
  return simOf(run, 0, n, unit);
}
