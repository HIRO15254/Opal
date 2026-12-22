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
import type { Certainty, Hand, Info } from "./info";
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

interface Said {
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
  const settled = others.length === 0 || (want?.call === text && want.certainty === "agreed");
  return { menu, want, others, settled };
}

/** Where an auction ended; null when everybody passed. */
interface End {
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

function endOf(calls: Array<Said>): End | null {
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

/**
 * The user's call `n` against the others, on the same deals: where the auctions end and what that
 * scores for the user's side. Null when there is nothing to compare.
 */
export async function simulateCall(
  solver: PlaySolver,
  info: Info,
  n: number,
  unit: Scored,
  deals = DEALS,
  confidence: Record<Certainty, number> = CONFIDENCE,
  pause?: Pause,
): Promise<Sim | null> {
  const choice = choiceAt(info, n);
  if (choice.settled) {
    return null;
  }
  const bids = [info.calls[n - 1].text, ...choice.others];
  const mine = new Set(SUITS.flatMap((u) => info.mine[u].split("").map((r) => u + r)));
  const others = SEATS.filter((s) => s !== info.hero);
  const { drawn, loose } = drawer(
    {
      unseen: SUITS.flatMap((u) => ORDER.split("").map((r) => u + r)).filter((c) => !mine.has(c)),
      hidden: others.map((seat) => ({ seat, left: 13, played: [], out: [] })),
      claims: info.claims.flatMap((c) => (c.phase === "auction" && c.n < n ? [c.id] : [])),
    },
    info.claims,
    confidence,
    mulberry(hash(`${info.key}@${n}`)),
  )(deals);
  const before = info.calls.slice(0, n - 1);

  const results = bids.map(() => ({
    scores: [] as Array<number>,
    ends: [] as Array<{ text: string; end: End | null; tricks: number }>,
  }));
  for (const hands of drawn) {
    await pause?.();
    const all: Record<Seat, Hand> = { N: info.mine, E: info.mine, S: info.mine, W: info.mine };
    others.forEach((seat, i) => {
      all[seat] = hands[i].left;
    });
    // Contracts in the same strain from the same side of the table share their tricks.
    const solved = new Map<string, number>();
    bids.forEach((bid, i) => {
      const end = endOf(playOut([...before, { seat: info.hero, text: bid }], info.hero, all));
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
      const score = contractScore(contract, isVulnerable(info.vulnerable, declarer), tricks);
      results[i].scores.push(sameSide(declarer, info.hero) ? score : -score);
      results[i].ends.push({ text: contractText(contract) + declarer, end, tricks });
    });
  }

  // The contract an auction most often ends in stands for it.
  const summary = (i: number): Sim["played"] => {
    const { ends, scores } = results[i];
    const counts = new Map<string, number>();
    for (const e of ends) {
      counts.set(e.text, (counts.get(e.text) ?? 0) + 1);
    }
    const [most, count] = [...counts].reduce((a, b) => (b[1] > a[1] ? b : a));
    const same = ends.filter((e) => e.text === most);
    const end = same[0].end;
    return {
      contract: end ? contractText(end.contract) : "Pass",
      declarer: end?.declarer ?? info.hero,
      share: count / ends.length,
      make: end ? same.filter((e) => e.tricks >= end.contract.level + 6).length / count : 0,
      tricks: meanOf(same.map((e) => e.tricks)).mean,
      score: meanOf(scores).mean,
    };
  };
  return {
    call: n,
    deals: drawn.length,
    loose,
    unit,
    played: summary(0),
    options: bids.slice(1).map((bid, k) => {
      const { mean, error } = meanOf(
        results[k + 1].scores.map((s, d) => against(unit, s, results[0].scores[d])),
      );
      const clear = Math.max(0, Math.abs(mean) - 2 * error);
      return { ...summary(k + 1), bid, gain: mean, sure: mean < 0 && clear > 0 ? -clear : clear };
    }),
  };
}
