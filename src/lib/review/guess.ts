// How the hidden hands probably look at every moment of a board: deals that fit what was known then
// are gathered and their hands counted. The odds (odds.ts) shuffle until a deal fits, which takes
// seconds where the claims hardly fit together. Here cards are exchanged between the hidden hands
// one pair at a time (Metropolis), from one moment on to the next, so that every board takes the
// same short time. Pure; the server runs it while the page is on its way
// (pages/boards/[id].server.ts).
import type { Seat, Suit } from "../bridge";
import { SEATS, SUITS } from "../bridge";
import type { Moment, Replay } from "../replay";
import { knownAt, seen, suitOf } from "../replay";
import type { Claim, Hand, Shows } from "./info";
import { CONFIDENCE, handHcp, loosened } from "./info";
import { hash, mulberry } from "./odds";
import type { DecisionKey } from "./prompt";

/** A hidden hand as dealt, over the deals drawn. */
export interface HandGuess {
  seat: Seat;
  /** The range the middle 80% of the deals lie in. */
  hcp: [number, number];
  length: Record<
    Suit,
    {
      range: [number, number];
      /** The lengths and how many of the deals have each, in percent, likeliest first. */
      each: Array<[length: number, percent: number]>;
    }
  >;
  /** The unseen honors and how often the hand holds each, in percent. */
  honors: Array<[card: string, percent: number]>;
}

/** By moment, one for each hidden hand. */
export type Guesses = Partial<Record<DecisionKey, Array<HandGuess>>>;

/**
 * The deals counted come in rounds. In each, every claim is taken as true or as nearly true
 * (loosened), true in as many of the rounds as its CONFIDENCE says: what the odds do per deal.
 */
const ROUNDS = 10;
const PER_ROUND = 20;
const DEALS = ROUNDS * PER_ROUND;
/** Exchanges tried between two deals counted, and before the first of a round. */
const APART = 10;
const FIRST = 80;
/** Lengths rarer than this, in percent, are not worth naming. */
const RARE = 5;

/**
 * How likely a deal is for every point or card it is off a claim, beside one that keeps it. Deals
 * find their way to the claims by it, and come as near as they can where not all can hold.
 */
const OFF = 0.03;

const RANKS = "AKQJT98765432";
const inOrder = (ranks: string) =>
  RANKS.split("")
    .filter((x) => ranks.includes(x))
    .join("");
const worth = (card: string) => Math.max(0, 4 - RANKS.indexOf(card[1]));

/** Whether a claim names cards, not only points and lengths. */
const names = (s: Shows): boolean => s.holding !== undefined || (s.either?.some(names) ?? false);

interface Holder {
  seat: Seat;
  /** The cards not seen yet, in no order, and the suits the hand has none left of. */
  left: Array<string>;
  out: Array<Suit>;
  played: Array<string>;
  /** By suit in order of rank only where `exact`: where a claim names cards. */
  dealt: Hand;
  exact: boolean;
  /** What each claim is taken to show, by round. */
  claims: Array<Array<Shows>>;
  /** What they show in this round, and how likely that makes the hand. */
  shows: Array<Shows>;
  weight: number;
}

const beyond = (n: number, [lo, hi]: [number, number]) => Math.max(0, lo - n, n - hi);

/** How many points and cards a hand as dealt is off a claim; 0 where it matches (fits). */
export function strays(h: Hand, s: Shows): number {
  let off = s.hcp ? beyond(handHcp(h), s.hcp) : 0;
  for (const u of SUITS) {
    const range = s.length?.[u];
    if (range) {
      off += beyond(h[u].length, range);
    }
  }
  if (s.balanced) {
    let doubletons = 0;
    for (const u of SUITS) {
      off += Math.max(0, 2 - h[u].length);
      doubletons += h[u].length === 2 ? 1 : 0;
    }
    off += Math.max(0, doubletons - 1);
  }
  for (const [a, op, b] of s.compare ?? []) {
    const more = h[a].length - h[b].length;
    off += op === "=" ? Math.abs(more) : Math.max(0, (op === ">" ? 1 : 0) - more);
  }
  if (s.either) {
    off += Math.min(...s.either.map((x) => strays(h, x)));
  }
  return off + (s.holding && !s.holding.anyOf.includes(h[s.holding.suit]) ? 1 : 0);
}

const weigh = (h: Holder, dealt: Hand) => OFF ** h.shows.reduce((n, s) => n + strays(dealt, s), 0);

/** A claim as taken in each of the rounds. */
function byRound(c: Claim, rand: () => number): Array<Shows> {
  const loose = loosened(c.shows);
  const sure = Math.round(CONFIDENCE[c.certainty] * ROUNDS);
  return Array.from({ length: ROUNDS }, (_, i) => ({
    shows: i < sure ? c.shows : loose,
    at: rand(),
  }))
    .sort((x, y) => x.at - y.at)
    .map((x) => x.shows);
}

/** The hand once one of its unseen cards is exchanged for another. */
function exchanged(h: Holder, gives: string, takes: string): Hand {
  const dealt = { ...h.dealt };
  const [from, to] = [suitOf(gives), suitOf(takes)];
  dealt[from] = dealt[from].replace(gives[1], "");
  dealt[to] += takes[1];
  if (h.exact) {
    dealt[to] = inOrder(dealt[to]);
  }
  return dealt;
}

/** The hidden hands at a moment, holding what they held in the last deal as far as they can. */
function holders(
  r: Replay,
  m: Moment,
  claims: Array<Claim>,
  last: Map<string, Seat>,
  rand: () => number,
): Array<Holder> {
  const visible = seen(r, m);
  const seats = SEATS.filter((s) => !visible.includes(s));
  const hands = m.kind === "card" ? m.before.hands : r.hands;
  const known = knownAt(claims, r, m);
  const all = seats.map((seat) => ({
    seat,
    room: SUITS.reduce((n, u) => n + hands[seat][u].length, 0),
    left: new Array<string>(),
    out: m.kind === "card" ? m.before.out[seat] : [],
    played: m.kind === "card" ? m.before.played[seat] : [],
    claims: known.filter((c) => c.seat === seat),
  }));
  const cards = seats
    .flatMap((s) => SUITS.flatMap((u) => hands[s][u].split("").map((x) => u + x)))
    .map((card) => ({ card, at: rand() }))
    .sort((x, y) => x.at - y.at)
    .map((x) => x.card);
  // First the cards only one hand can hold, then those that can stay, then the rest.
  const free = cards.filter((c) => {
    const can = all.filter((h) => !h.out.includes(suitOf(c)));
    if (can.length === 1) {
      can[0].left.push(c);
    }
    return can.length > 1;
  });
  const rest = free.filter((c) => {
    const h = all.find((x) => x.seat === last.get(c));
    if (!h || h.left.length >= h.room) {
      return true;
    }
    h.left.push(c);
    return false;
  });
  for (const c of rest) {
    all.find((h) => h.left.length < h.room)?.left.push(c);
  }
  return all.map((h) => {
    const of = (u: Suit) =>
      inOrder([...h.left, ...h.played].flatMap((c) => (suitOf(c) === u ? c[1] : [])).join(""));
    return {
      ...h,
      dealt: { S: of("S"), H: of("H"), D: of("D"), C: of("C") },
      exact: h.claims.some((c) => names(c.shows)),
      claims: h.claims.map((c) => byRound(c, rand)),
      shows: [],
      weight: 1,
    };
  });
}

/** Tries to exchange a card between two hidden hands. */
function exchange(all: Array<Holder>, rand: () => number) {
  const pick = (n: number) => Math.floor(rand() * n);
  const i = pick(all.length);
  const a = all[i];
  const b = all[(i + 1 + pick(all.length - 1)) % all.length];
  const [x, y] = [pick(a.left.length), pick(b.left.length)];
  const [mine, yours] = [a.left[x], b.left[y]];
  if (!mine || !yours || a.out.includes(suitOf(yours)) || b.out.includes(suitOf(mine))) {
    return;
  }
  const [da, db] = [exchanged(a, mine, yours), exchanged(b, yours, mine)];
  // Small cards of a suit change nothing a claim speaks of.
  const same =
    !a.exact && !b.exact && suitOf(mine) === suitOf(yours) && worth(mine) === worth(yours);
  const [wa, wb] = same ? [a.weight, b.weight] : [weigh(a, da), weigh(b, db)];
  if (rand() * a.weight * b.weight < wa * wb) {
    a.left[x] = yours;
    b.left[y] = mine;
    a.dealt = da;
    b.dealt = db;
    a.weight = wa;
    b.weight = wb;
  }
}

/** The values the middle 80% lie between. */
function middle(values: Array<number>): [number, number] {
  const row = [...values].sort((x, y) => x - y);
  return [row[Math.floor(row.length * 0.1)], row[Math.ceil(row.length * 0.9) - 1]];
}

const percent = (n: number) => Math.round((n / DEALS) * 100);

function lengthOf(values: Array<number>): HandGuess["length"][Suit] {
  const counts = new Map<number, number>();
  for (const n of values) {
    counts.set(n, (counts.get(n) ?? 0) + 1);
  }
  return {
    range: middle(values),
    each: [...counts]
      .sort((x, y) => y[1] - x[1])
      .flatMap(([n, c]): Array<[number, number]> => (percent(c) < RARE ? [] : [[n, percent(c)]])),
  };
}

/** `key` names the board, so that it is always drawn the same. */
export function guessBoard(r: Replay, claims: Array<Claim>, key: string): Guesses {
  const rand = mulberry(hash(key));
  const guesses: Guesses = {};
  let last = new Map<string, Seat>();
  for (const m of r.moments) {
    const all = holders(r, m, claims, last, rand);
    const honors = SUITS.flatMap((u) => ["A", "K", "Q", "J"].map((x) => u + x)).filter((c) =>
      all.some((h) => h.left.includes(c)),
    );
    const drawn = all.map((h) => ({
      seat: h.seat,
      hcp: new Array<number>(),
      length: {
        S: new Array<number>(),
        H: new Array<number>(),
        D: new Array<number>(),
        C: new Array<number>(),
      },
      honors: new Map(honors.map((c) => [c, 0])),
    }));
    for (let n = 0; n < DEALS; n++) {
      if (n % PER_ROUND === 0) {
        for (const h of all) {
          h.shows = h.claims.map((c) => c[n / PER_ROUND]);
          h.weight = weigh(h, h.dealt);
        }
        for (let k = 0; k < FIRST; k++) {
          exchange(all, rand);
        }
      }
      for (let k = 0; k < APART; k++) {
        exchange(all, rand);
      }
      for (const [i, h] of all.entries()) {
        drawn[i].hcp.push(handHcp(h.dealt));
        for (const u of SUITS) {
          drawn[i].length[u].push(h.dealt[u].length);
        }
        for (const c of honors) {
          if (h.left.includes(c)) {
            drawn[i].honors.set(c, (drawn[i].honors.get(c) ?? 0) + 1);
          }
        }
      }
    }
    last = new Map(all.flatMap((h) => h.left.map((c) => [c, h.seat])));
    guesses[m.key] = drawn.map((d) => ({
      seat: d.seat,
      hcp: middle(d.hcp),
      length: {
        S: lengthOf(d.length.S),
        H: lengthOf(d.length.H),
        D: lengthOf(d.length.D),
        C: lengthOf(d.length.C),
      },
      honors: [...d.honors].map(([c, n]) => [c, percent(n)]),
    }));
  }
  return guesses;
}
