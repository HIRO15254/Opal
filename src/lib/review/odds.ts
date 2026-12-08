// Odds for each decision in the play: deals are drawn that agree with what the user knew then,
// and every legal card is played out double dummy on each of them. How the hidden cards really
// lay is never used. The solver is passed in, so this runs in the browser worker and in tests.
import type { Seat, Suit } from "../bridge";
import { nextSeat, sameSide, SEATS, SUITS } from "../bridge";
import type { PlaySolver } from "./dd";
import type { Certainty, Claim, Hand, Info, View } from "./info";
import { CONFIDENCE, fits, handHcp } from "./info";
import { ORDER } from "./leads";

/**
 * About the decision with what was known, never about how it turned out. Cards get theirs from
 * the odds, which cannot tell a hard find from a routine one: `good` is for calls only.
 */
export const VERDICTS = ["good", "fine", "questionable", "mistake"] as const;
export type Verdict = (typeof VERDICTS)[number];

export interface Odds {
  deals: number;
  /** Of those, drawn from the cards seen alone because the claims could not be met together. */
  loose: number;
  /** Every legal card, best first. */
  options: Array<{
    card: string;
    /** The user's side's expected tricks on the whole deal. */
    tricks: number;
    /** The chance of making (or defeating) the contract. */
    goal: number;
    /** Expected tricks given up against the best card, deal by deal. */
    loss: number;
    /** The part of that loss which is clear of the sampling error (two standard errors). */
    sure: number;
  }>;
  /** Each hidden hand as dealt: the middle 80% of its HCP and its most likely length per suit. */
  seats: Array<{
    seat: Seat;
    hcp: [number, number];
    lengths: Array<{ suit: Suit; length: number; chance: number }>;
  }>;
  /** Where each unseen honor most likely is. */
  honors: Array<{ card: string; seat: Seat; chance: number }>;
}

/**
 * Expected tricks, clear of the sampling error, that a card may give up and still be as good as
 * the best, or that make it a mistake.
 */
export const BANDS = { fine: 0.05, mistake: 0.25 };

/** Where a loss, clear of the sampling error, falls: 0 as good as the best, 1 between, 2 a mistake. */
export const levelOf = (sure: number, bands = BANDS) =>
  sure >= bands.mistake ? 2 : sure >= bands.fine ? 1 : 0;

export interface Judged {
  verdict: Verdict;
  /** The cards as good as the best that also keep the lead agreements. */
  indicated: Array<string>;
  /** Expected tricks the played card gives up against the best one, and the part of it that
   * is clear of the sampling error. */
  loss: number;
  sure: number;
}

const LOW = "23456789TJQKA";
// Shuffles tried per decision before the claims are dropped, and per set of claims taken as true.
const MAX_TRIES = 1_500_000;
const PER_BELIEF = 20_000;

const empty = (): Hand => ({ S: "", H: "", D: "", C: "" });

function mulberry(seed: number) {
  let a = seed;
  return () => {
    a = (a + 0x6d_2b_79_f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4_294_967_296;
  };
}

// FNV-1a, so the same decision always draws the same deals.
const hash = (text: string) =>
  text.split("").reduce((h, c) => Math.imul(h ^ c.charCodeAt(0), 16_777_619), 2_166_136_261);

interface Drawn {
  /** The cards a hidden hand still holds, and the hand as dealt. */
  left: Hand;
  dealt: Hand;
}

/**
 * Deals of the unseen cards to the hidden hands. Each claim is taken as true with its confidence
 * and deals are redrawn until they fit the claims taken as true; cards seen always hold.
 */
function draw(
  view: View,
  claims: Array<Claim>,
  deals: number,
  confidence: Record<Certainty, number>,
  rand: () => number,
) {
  const unseen = SUITS.flatMap((suit) =>
    ORDER.split("").flatMap((rank) => (view.unseen.includes(suit + rank) ? [{ suit, rank }] : [])),
  );
  const shown = view.hidden.map((h) => {
    const hand = empty();
    for (const suit of SUITS) {
      hand[suit] = ORDER.split("")
        .filter((r) => h.played.includes(suit + r))
        .join("");
    }
    return hand;
  });
  const about = claims.flatMap((claim) => {
    const i = view.hidden.findIndex((h) => h.seat === claim.seat);
    return i >= 0 && view.claims.includes(claim.id) ? [{ i, claim }] : [];
  });
  const owners = view.hidden.flatMap((h, i) => Array.from({ length: h.left }, () => i));

  const attempt = (): Array<Drawn> | null => {
    for (let i = owners.length - 1; i > 0; i--) {
      const j = Math.floor(rand() * (i + 1));
      [owners[i], owners[j]] = [owners[j], owners[i]];
    }
    const hands = view.hidden.map(() => ({ left: empty(), dealt: empty() }));
    unseen.forEach((c, j) => {
      hands[owners[j]].left[c.suit] += c.rank;
    });
    for (const [i, h] of view.hidden.entries()) {
      const { left, dealt } = hands[i];
      if (h.out.some((u) => left[u] !== "")) {
        return null;
      }
      for (const suit of SUITS) {
        const all = left[suit] + shown[i][suit];
        dealt[suit] = shown[i][suit]
          ? ORDER.split("")
              .filter((r) => all.includes(r))
              .join("")
          : all;
      }
    }
    return hands;
  };

  const drawn: Array<Array<Drawn>> = [];
  let tries = 0;
  let loose = 0;
  while (drawn.length < deals) {
    const strict = tries < MAX_TRIES;
    const on = strict ? about.filter((x) => rand() < confidence[x.claim.certainty]) : [];
    for (let k = 0; k < PER_BELIEF; k++) {
      tries++;
      const hands = attempt();
      if (hands && on.every((x) => fits(hands[x.i].dealt, x.claim.shows))) {
        drawn.push(hands);
        loose += strict ? 0 : 1;
        break;
      }
    }
  }
  return { drawn, loose };
}

/** The cards still held, the current trick and who led it. */
interface Position {
  trump: Suit | null;
  leader: Seat;
  /** Cards played to the current trick, from the leader on. */
  trick: Array<string>;
  hands: Record<Seat, Hand>;
}

/** The card that wins a full trick. */
function winning(trick: Array<string>, trump: Suit | null) {
  return trick.reduce((best, c) => {
    if ((c[0] === trump) !== (best[0] === trump)) {
      return c[0] === trump ? c : best;
    }
    return c[0] === best[0] && LOW.indexOf(c[1]) > LOW.indexOf(best[1]) ? c : best;
  });
}

/**
 * Per legal card of the player to move: the tricks that player's side still takes, the current
 * trick included. When every legal card is equivalent the solver does not search and scores
 * them -2, so the card is played and the rest solved.
 */
function solve(solver: PlaySolver, p: Position): Map<string, number> {
  const inSuit = [0, 0, 0];
  const inRank = [0, 0, 0];
  p.trick.forEach((c, i) => {
    inSuit[i] = "SHDC".indexOf(c[0]);
    inRank[i] = LOW.indexOf(c[1]) + 2;
  });
  const solved = solver.SolveBoardPBN(
    {
      trump: p.trump ? SUITS.indexOf(p.trump) : 4,
      first: SEATS.indexOf(p.leader),
      currentTrickSuit: inSuit,
      currentTrickRank: inRank,
      remainCards: `N:${SEATS.map((s) => SUITS.map((u) => p.hands[s][u]).join(".")).join(" ")}`,
    },
    -1, // no target: find the maximum
    3, // every legal card with its score
    0,
  );
  // `equals` holds the equivalent lower cards, one bit per rank.
  const scores = new Map<string, number>();
  for (let j = 0; j < solved.cards; j++) {
    const suit = SUITS[solved.suit[j]];
    scores.set(suit + LOW[solved.rank[j] - 2], solved.score[j]);
    for (let r = 2; r <= 14; r++) {
      if (solved.equals[j] & (1 << r)) {
        scores.set(suit + LOW[r - 2], solved.score[j]);
      }
    }
  }
  if (solved.cards !== 1 || solved.score[0] !== -2) {
    return scores;
  }
  const value = afterPlaying(solver, p, SUITS[solved.suit[0]], LOW[solved.rank[0] - 2]);
  return new Map([...scores.keys()].map((c) => [c, value]));
}

/** The tricks the side of the player to move still takes once it plays the card. */
function afterPlaying(solver: PlaySolver, p: Position, suit: Suit, rank: string): number {
  const mover = nextSeat(p.leader, p.trick.length);
  const left = SUITS.reduce((n, u) => n + p.hands[mover][u].length, 0);
  const hands = {
    ...p.hands,
    [mover]: { ...p.hands[mover], [suit]: p.hands[mover][suit].replace(rank, "") },
  };
  const trick = [...p.trick, suit + rank];
  // The next player in a trick is always an opponent: it takes the rest of the tricks.
  if (trick.length < 4) {
    return left - Math.max(...solve(solver, { ...p, trick, hands }).values());
  }
  const winner = nextSeat(p.leader, trick.indexOf(winning(trick, p.trump)));
  const ours = sameSide(winner, mover);
  if (left === 1) {
    return ours ? 1 : 0;
  }
  const next = Math.max(
    ...solve(solver, { trump: p.trump, leader: winner, trick: [], hands }).values(),
  );
  return ours ? 1 + next : left - 1 - next;
}

function oddsAt(
  solver: PlaySolver,
  info: Info,
  view: View,
  deals: number,
  confidence: Record<Certainty, number>,
): Odds {
  const rand = mulberry(hash(`${info.key}#${view.n}`));
  const { drawn, loose } = draw(view, info.claims, deals, confidence, rand);
  const trump = info.contract.strain === "NT" ? null : info.contract.strain;
  const need = info.declaring ? info.contract.level + 6 : 8 - info.contract.level;
  const have = info.declaring ? view.won.declarer : view.won.defence;
  const trick = view.sofar.map((p) => p.card);

  // Per card: the user's side's tricks on each deal drawn.
  const per = new Map<string, Array<number>>();
  for (const hands of drawn) {
    const all: Record<Seat, Hand> = { N: empty(), E: empty(), S: empty(), W: empty() };
    for (const v of view.visible) {
      all[v.seat] = v.hand;
    }
    view.hidden.forEach((h, i) => {
      all[h.seat] = hands[i].left;
    });
    for (const [card, score] of solve(solver, { trump, leader: view.leader, trick, hands: all })) {
      const won = per.get(card);
      if (won) {
        won.push(have + score);
      } else {
        per.set(card, [have + score]);
      }
    }
  }

  const n = drawn.length;
  const mean = (xs: Array<number>) => xs.reduce((sum, x) => sum + x, 0) / n;
  const rows = [...per]
    .map(([card, won]) => ({ card, won, tricks: mean(won) }))
    .sort((x, y) => y.tricks - x.tricks);
  return {
    deals: n,
    loose,
    options: rows.map(({ card, won, tricks }) => {
      const given = won.map((w, d) => rows[0].won[d] - w);
      const loss = mean(given);
      const error = Math.sqrt(given.reduce((sum, g) => sum + (g - loss) ** 2, 0)) / n;
      return {
        card,
        tricks,
        goal: won.filter((w) => w >= need).length / n,
        loss,
        sure: Math.max(0, loss - 2 * error),
      };
    }),
    seats: view.hidden.map((h, i) => {
      const points = drawn.map((d) => handHcp(d[i].dealt)).sort((x, y) => x - y);
      return {
        seat: h.seat,
        hcp: [points[Math.floor(n * 0.1)], points[Math.ceil(n * 0.9) - 1]],
        lengths: SUITS.map((suit) => {
          const counts = new Map<number, number>();
          for (const d of drawn) {
            const length = d[i].dealt[suit].length;
            counts.set(length, (counts.get(length) ?? 0) + 1);
          }
          const [length, count] = [...counts].sort((x, y) => y[1] - x[1])[0];
          return { suit, length, chance: count / n };
        }),
      };
    }),
    honors: SUITS.flatMap((suit) =>
      "AKQJ".split("").flatMap((rank) => {
        if (!view.unseen.includes(suit + rank)) {
          return [];
        }
        const held = view.hidden.map(
          (_, i) => drawn.filter((d) => d[i].left[suit].includes(rank)).length,
        );
        const most = held.indexOf(Math.max(...held));
        return [{ card: suit + rank, seat: view.hidden[most].seat, chance: held[most] / n }];
      }),
    ),
  };
}

/**
 * Odds for every decision of the user in the play, by card number. `confidence` is the chance
 * that a claim of each kind holds.
 */
export function analyseOdds(
  solver: PlaySolver,
  info: Info,
  deals = 200,
  confidence = CONFIDENCE,
): Map<number, Odds> {
  // With dummy still hidden (the user's opening lead) a deal takes about ten times as long.
  return new Map(
    info.views.map((v) => [
      v.n,
      oddsAt(solver, info, v, v.hidden.length > 2 ? Math.ceil(deals / 4) : deals, confidence),
    ]),
  );
}

/**
 * The verdict on a played card from the odds alone. `systemic` are the cards the lead agreements
 * allow (empty when none apply): a card outside them is questionable even when it costs nothing.
 */
export function judge(odds: Odds, played: string, systemic: Array<string>, bands = BANDS): Judged {
  const best = odds.options.filter((o) => levelOf(o.sure, bands) === 0).map((o) => o.card);
  const agreed = best.filter((c) => systemic.length === 0 || systemic.includes(c));
  const indicated = agreed.length > 0 ? agreed : best;
  const mine = odds.options.find((o) => o.card === played) ?? odds.options[0];
  const level = levelOf(mine.sure, bands);
  const verdict =
    level === 2 ? "mistake" : level === 1 || !indicated.includes(played) ? "questionable" : "fine";
  return { verdict, indicated, loss: mine.loss, sure: mine.sure };
}
