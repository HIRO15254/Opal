// Odds for each decision in the play: deals are drawn that agree with what the user knew then,
// and every legal card is played out double dummy on each of them. The cards are compared at the
// board's scoring. How the hidden cards really lay is never used. The solver is passed in, so
// this runs in the browser worker and in tests.
import type { Seat, Suit } from "../bridge";
import { nextSeat, sameSide, SEATS, SUITS } from "../bridge";
import type { Scored, Unit } from "../score";
import { against, contractScore, isVulnerable } from "../score";
import type { PlaySolver } from "./dd";
import type { Certainty, Claim, Hand, Info, View } from "./info";
import { CONFIDENCE, fits, handHcp, loosened } from "./info";
import type { Agreement } from "./leads";
import { ORDER } from "./leads";

/**
 * About the decision with what was known, never about how it turned out. Cards get theirs from
 * the odds, which cannot tell a hard find from a routine one: `good` is for calls only.
 */
export const VERDICTS = ["good", "fine", "questionable", "mistake"] as const;
export type Verdict = (typeof VERDICTS)[number];

/** The layout of the hidden hands on which the played card gives up most against the best one. */
export interface Why {
  /** The best card: what the played one is compared with. */
  against: string;
  /** A card a hidden hand holds or does not hold, or a hidden hand's length in a suit as dealt. */
  when:
    | { seat: Seat; card: string; holds: boolean }
    | { seat: Seat; suit: Suit; length: [number, number] };
  /** How many of the deals have the layout. */
  share: number;
  /** What the played card gives up on average on those deals, and on the others. */
  loss: number;
  otherwise: number;
  /** One such deal: the cards the hidden hands still hold and the user's side's tricks with each card. */
  example: { hands: Array<{ seat: Seat; hand: Hand }>; played: number; best: number };
}

export interface Odds {
  deals: number;
  /** Of those, drawn from the cards seen alone because the claims could not be met together. */
  loose: number;
  /** What `loss` and `sure` count. Odds computed before the scoring was used lack it: tricks. */
  unit?: Scored;
  /** Every legal card, best first. */
  options: Array<{
    card: string;
    /** The user's side's expected tricks on the whole deal. */
    tricks: number;
    /** The chance of making (or defeating) the contract. */
    goal: number;
    /** What the card gives up against the best card on the same deals, on average. */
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
  /** Where the card the user played loses; null when it gives up nothing or loses everywhere. */
  why?: Why | null;
  /** The same for every card that gives something up, where it was asked for. */
  whys?: Record<string, Why>;
}

/**
 * A loss, clear of the sampling error, that a card may give up and still be as good as the best
 * (`fine`) and that makes it a mistake. `medium` and `large`: where the size of a loss changes;
 * a mistake as large as `large` is a blunder (grade.ts).
 * Set on the boards reviewed so far: at IMPs an overtrick given up for certain is about 1, a
 * contract put at risk 3 to 10, a game or a doubled penalty given away 5 and more.
 */
export interface Bands {
  fine: number;
  mistake: number;
}
export const BANDS: Record<Unit, Bands & { medium: number; large: number }> = {
  imp: { fine: 0.3, mistake: 1.5, medium: 2, large: 5 },
  mp: { fine: 0.05, mistake: 0.25, medium: 0.15, large: 0.5 },
  tricks: { fine: 0.05, mistake: 0.25, medium: 0.15, large: 0.4 },
};

/** Where a loss falls: 0 as good as the best, 1 between, 2 a mistake. */
export const levelOf = (loss: number, bands: Bands) =>
  loss >= bands.mistake ? 2 : loss >= bands.fine ? 1 : 0;

export interface Judged {
  verdict: Verdict;
  /** The cards as good as the best that also keep the carding agreements. */
  indicated: Array<string>;
  unit: Unit;
  deals: number;
  /** What the played card gives up against the best one, and the part of it that is clear of
   * the sampling error. */
  loss: number;
  sure: number;
  /** The average loss says worse than the verdict, but it is not clear of the sampling error. */
  unsettled: boolean;
  /** How often the played card makes (or defeats) the contract, and the best card's chance. */
  chance: { played: number; best: number };
  /** The user's side's expected tricks with the played card and with the best one. */
  tricks: { played: number; best: number };
  /** The carding agreement on the suit played, and whether the card keeps it. */
  rule: { id: string; kept: boolean } | null;
  why: Why | null;
}

/** How much a doubtful decision gives up; `none` for one that only breaks an agreement. */
export const SEVERITIES = ["none", "small", "medium", "large"] as const;
export type Severity = (typeof SEVERITIES)[number];

/** The size of a loss that is clear of the sampling error. */
export function sizeOf(sure: number, unit: Unit): Severity {
  const bands = BANDS[unit];
  return sure >= bands.large
    ? "large"
    : sure >= bands.medium
      ? "medium"
      : sure >= bands.fine
        ? "small"
        : "none";
}

const LOW = "23456789TJQKA";
// Shuffles tried per decision before the claims are dropped, and per set of claims taken as true.
const MAX_TRIES = 1_500_000;
const PER_BELIEF = 20_000;
// While the sampling error leaves the played card's verdict open, up to this many times the
// deals asked for are drawn.
const MAX_GROWTH = 4;

const empty = (): Hand => ({ S: "", H: "", D: "", C: "" });

export function mulberry(seed: number) {
  let a = seed;
  return () => {
    a = (a + 0x6d_2b_79_f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4_294_967_296;
  };
}

// FNV-1a, so the same decision always draws the same deals.
export const hash = (text: string) =>
  text.split("").reduce((h, c) => Math.imul(h ^ c.charCodeAt(0), 16_777_619), 2_166_136_261);

export interface Drawn {
  /** The cards a hidden hand still holds, and the hand as dealt. */
  left: Hand;
  dealt: Hand;
}

/**
 * Draws deals of the unseen cards to the hidden hands, as many as asked for at each call. Each
 * claim is taken as true with its confidence, otherwise as nearly true (loosened), and deals are
 * redrawn until they fit; cards seen always hold. `loose` counts the deals drawn after the claims were
 * given up.
 */
export function drawer(
  view: Pick<View, "unseen" | "hidden" | "claims">,
  claims: Array<Claim>,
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
    return i >= 0 && view.claims.includes(claim.id)
      ? [{ i, claim, loose: loosened(claim.shows) }]
      : [];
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

  let tries = 0;
  return (deals: number) => {
    const drawn: Array<Array<Drawn>> = [];
    let loose = 0;
    while (drawn.length < deals) {
      const strict = tries < MAX_TRIES;
      const on = strict
        ? about.map((x) => ({
            i: x.i,
            shows: rand() < confidence[x.claim.certainty] ? x.claim.shows : x.loose,
          }))
        : [];
      for (let k = 0; k < PER_BELIEF; k++) {
        tries++;
        const hands = attempt();
        if (hands && on.every((x) => fits(hands[x.i].dealt, x.shows))) {
          drawn.push(hands);
          loose += strict ? 0 : 1;
          break;
        }
      }
    }
    return { drawn, loose };
  };
}

/**
 * Called between the deals: the server lets other requests have a turn, and its clock only moves on
 * when it does.
 */
export type Pause = () => Promise<void>;

/** The cards still held, the current trick and who led it. */
interface Position {
  trump: Suit | null;
  leader: Seat;
  /** Cards played to the current trick, from the leader on. */
  trick: Array<string>;
  hands: Record<Seat, Hand>;
}

const pbn = (hands: Record<Seat, Hand>) =>
  `N:${SEATS.map((s) => SUITS.map((u) => hands[s][u]).join(".")).join(" ")}`;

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
      remainCards: pbn(p.hands),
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

/** The most tricks the side on lead takes with all four hands in view, each holding 13 cards. */
export function leaderTricks(
  solver: PlaySolver,
  trump: Suit | null,
  leader: Seat,
  hands: Record<Seat, Hand>,
): number {
  return solver.SolveBoardPBN(
    {
      trump: trump ? SUITS.indexOf(trump) : 4,
      first: SEATS.indexOf(leader),
      currentTrickSuit: [0, 0, 0],
      currentTrickRank: [0, 0, 0],
      remainCards: pbn(hands),
    },
    -1, // no target: find the maximum
    1, // one of the best cards is enough
    1, // always search, also when the leader's cards are all equivalent
  ).score[0];
}

/** The mean of the values and its standard error. */
export function meanOf(values: Array<number>) {
  const n = values.length;
  const mean = values.reduce((sum, x) => sum + x, 0) / n;
  return { mean, error: Math.sqrt(values.reduce((sum, x) => sum + (x - mean) ** 2, 0)) / n };
}

interface Ranked {
  options: Odds["options"];
  /** What each card gives up against the best one on each deal. */
  given: Map<string, Array<number>>;
}

/**
 * The cards of a decision best first, from the user's side's tricks with each card on each deal.
 * The best card gives up least against the best result of each deal; every card is then set
 * against it deal by deal.
 */
export function rankCards(
  per: Map<string, Array<number>>,
  unit: Scored,
  /** The user's side's score when it takes this many tricks, and the tricks its goal needs. */
  score: (won: number) => number,
  need: number,
): Ranked {
  const n = per.values().next().value?.length ?? 0;
  const cards = [...per].map(([card, won]) => ({
    card,
    won,
    scores: won.map(score),
    tricks: won.reduce((sum, w) => sum + w, 0) / n,
  }));
  const top = Array.from({ length: n }, (_, d) => Math.max(...cards.map((c) => c.scores[d])));
  const versus = (best: Array<number>) =>
    cards.map((c) => {
      const given = c.scores.map((s, d) => against(unit, best[d], s));
      return { ...c, given, ...meanOf(given) };
    });
  let rows = versus(top);
  // Being set against another card is not always transitive: a card that still beats the best
  // one becomes the best.
  for (let step = 0; step < 4; step++) {
    const best = rows.reduce((x, y) => (y.mean < x.mean ? y : x));
    if (step > 0 && best.mean >= 0) {
      break;
    }
    rows = versus(best.scores);
  }
  rows.sort((x, y) => x.mean - y.mean || y.tricks - x.tricks);
  return {
    options: rows.map((r) => ({
      card: r.card,
      tricks: r.tricks,
      goal: r.won.filter((w) => w >= need).length / n,
      loss: r.mean,
      sure: Math.max(0, r.mean - 2 * r.error),
    })),
    given: new Map(rows.map((r) => [r.card, r.given])),
  };
}

const HONORS = "AKQJT";

/** A layout of the hidden hands and, per deal drawn, whether the deal has it. */
interface Layout {
  when: Why["when"];
  has: Array<boolean>;
}

/**
 * The layout of the hidden hands that best tells the deals where the played card loses from the
 * rest: the card or the suit length that splits the deals with the most of the loss on one side.
 * Null when the card loses about as much either way.
 */
export function explain(a: {
  hidden: Array<Seat>;
  drawn: Array<Array<Drawn>>;
  unseen: Array<string>;
  /** The best card, and per deal: what the played card gives up against it, and the user's
   * side's tricks with each. */
  against: string;
  given: Array<number>;
  played: Array<number>;
  best: Array<number>;
}): Why | null {
  const n = a.drawn.length;
  // Two hidden hands hold the unseen cards between them: what one holds says what the other does.
  const seats = a.hidden.length === 2 ? [0] : a.hidden.map((_, i) => i);
  const layouts = seats.flatMap((i) => [
    ...a.unseen.flatMap((card): Array<Layout> => {
      const suit = SUITS.find((u) => u === card[0]);
      return suit && HONORS.includes(card[1])
        ? [
            {
              when: { seat: a.hidden[i], card, holds: true },
              has: a.drawn.map((d) => d[i].left[suit].includes(card[1])),
            },
          ]
        : [];
    }),
    ...SUITS.flatMap((suit) =>
      Array.from({ length: 13 }, (_, k): Layout => ({
        when: { seat: a.hidden[i], suit, length: [k + 1, 13] },
        has: a.drawn.map((d) => d[i].dealt[suit].length > k),
      })),
    ),
  ]);
  let found: (Layout & { apart: number; flip: boolean }) | null = null;
  for (const { when, has } of layouts) {
    const count = has.filter(Boolean).length;
    if (count < n * 0.05 || count > n * 0.95) {
      continue;
    }
    const inside = a.given.reduce((sum, g, d) => sum + (has[d] ? g : 0), 0) / count;
    const outside = a.given.reduce((sum, g, d) => sum + (has[d] ? 0 : g), 0) / (n - count);
    const apart = count * (n - count) * (inside - outside) ** 2;
    if (!found || apart > found.apart) {
      found = { when, has, apart, flip: inside < outside };
    }
  }
  if (!found) {
    return null;
  }
  const { flip, when: split } = found;
  const has = found.has.map((x) => x !== flip);
  const deals = has.flatMap((x, d) => (x ? [d] : []));
  const loss = deals.reduce((sum, d) => sum + a.given[d], 0) / deals.length;
  const otherwise = a.given.reduce((sum, g, d) => sum + (has[d] ? 0 : g), 0) / (n - deals.length);
  if (loss <= 0 || otherwise > loss / 2) {
    return null;
  }
  const other = a.hidden.find((s) => s !== split.seat);
  const when: Why["when"] = !flip
    ? split
    : "card" in split
      ? a.hidden.length === 2 && other
        ? { ...split, seat: other }
        : { ...split, holds: false }
      : { ...split, length: [0, split.length[0] - 1] };
  const at = deals.reduce((x, d) => (a.given[d] > a.given[x] ? d : x));
  return {
    against: a.against,
    when,
    share: deals.length / n,
    loss,
    otherwise,
    example: {
      hands: a.hidden.map((seat, i) => ({ seat, hand: a.drawn[at][i].left })),
      played: a.played[at],
      best: a.best[at],
    },
  };
}

/** The user's side's score for the tricks it takes on the whole deal. */
function scorer(info: Pick<Info, "contract" | "declarer" | "declaring" | "vulnerable">) {
  const vulnerable = isVulnerable(info.vulnerable, info.declarer);
  return (won: number) =>
    info.declaring
      ? contractScore(info.contract, vulnerable, won)
      : -contractScore(info.contract, vulnerable, 13 - won);
}

async function oddsAt(
  solver: PlaySolver,
  info: Info,
  view: View,
  unit: Scored,
  deals: number,
  confidence: Record<Certainty, number>,
  pause: Pause | undefined,
  every: boolean,
): Promise<Odds> {
  const more = drawer(view, info.claims, confidence, mulberry(hash(`${info.key}#${view.n}`)));
  const trump = info.contract.strain === "NT" ? null : info.contract.strain;
  const need = info.declaring ? info.contract.level + 6 : 8 - info.contract.level;
  const have = info.declaring ? view.won.declarer : view.won.defence;
  const trick = view.sofar.map((p) => p.card);
  const score = scorer(info);
  const played = info.cards[view.n - 1]?.card;

  const drawn: Array<Array<Drawn>> = [];
  // Per card: the user's side's tricks on each deal drawn.
  const per = new Map<string, Array<number>>();
  let loose = 0;
  const grow = async (batch: number) => {
    const next = more(batch);
    loose += next.loose;
    for (const hands of next.drawn) {
      await pause?.();
      const all: Record<Seat, Hand> = { N: empty(), E: empty(), S: empty(), W: empty() };
      for (const v of view.visible) {
        all[v.seat] = v.hand;
      }
      view.hidden.forEach((h, i) => {
        all[h.seat] = hands[i].left;
      });
      for (const [card, won] of solve(solver, { trump, leader: view.leader, trick, hands: all })) {
        const list = per.get(card);
        if (list) {
          list.push(have + won);
        } else {
          per.set(card, [have + won]);
        }
      }
      drawn.push(hands);
    }
    return rankCards(per, unit, score, need);
  };
  // More deals are drawn while the sampling error leaves the played card's verdict open.
  let ranked = await grow(deals);
  let mine = ranked.options.find((o) => o.card === played);
  while (
    mine &&
    drawn.length < deals * MAX_GROWTH &&
    levelOf(mine.loss, BANDS[unit]) !== levelOf(mine.sure, BANDS[unit])
  ) {
    ranked = await grow(drawn.length);
    mine = ranked.options.find((o) => o.card === played);
  }

  const n = drawn.length;
  const best = ranked.options[0];
  const whyOf = (o: Odds["options"][number]) =>
    o.card !== best.card && levelOf(o.loss, BANDS[unit]) > 0
      ? explain({
          hidden: view.hidden.map((h) => h.seat),
          drawn,
          unseen: view.unseen,
          against: best.card,
          given: ranked.given.get(o.card) ?? [],
          played: per.get(o.card) ?? [],
          best: per.get(best.card) ?? [],
        })
      : null;
  return {
    deals: n,
    loose,
    unit,
    options: ranked.options,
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
    why: mine ? whyOf(mine) : null,
    ...(every && {
      whys: Object.fromEntries(
        ranked.options.flatMap((o) => {
          const why = whyOf(o);
          return why ? [[o.card, why]] : [];
        }),
      ),
    }),
  };
}

/**
 * Odds for every decision of the user in the play, by card number, at the board's scoring.
 * `confidence` is the chance that a claim of each kind holds.
 */
export async function analyseOdds(
  solver: PlaySolver,
  info: Info,
  unit: Scored,
  deals = 200,
  confidence = CONFIDENCE,
  pause?: Pause,
  every = false,
): Promise<Map<number, Odds>> {
  // With dummy still hidden (the user's opening lead) a deal takes about ten times as long.
  const found = new Map<number, Odds>();
  for (const v of info.views) {
    const n = v.hidden.length > 2 ? Math.ceil(deals / 4) : deals;
    found.set(v.n, await oddsAt(solver, info, v, unit, n, confidence, pause, every));
  }
  return found;
}

/**
 * The verdict on a played card from the odds alone. A card that breaks a carding agreement
 * (agreementsAt) is questionable even when it costs nothing.
 */
export function judge(
  odds: Odds,
  played: string,
  agreements: Array<Agreement>,
  bands: Bands = BANDS[odds.unit ?? "tricks"],
): Judged {
  const allows = (card: string) =>
    agreements.every((g) => g.suit !== card[0] || g.allowed.includes(card));
  const best = odds.options.filter((o) => levelOf(o.sure, bands) === 0).map((o) => o.card);
  const agreed = best.filter(allows);
  const indicated = agreed.length > 0 ? agreed : best;
  const top = odds.options[0];
  const mine = odds.options.find((o) => o.card === played) ?? top;
  const level = levelOf(mine.sure, bands);
  const verdict =
    level === 2 ? "mistake" : level === 1 || !indicated.includes(played) ? "questionable" : "fine";
  const rule = agreements.find((g) => g.suit === played[0])?.rule;
  return {
    verdict,
    indicated,
    unit: odds.unit ?? "tricks",
    deals: odds.deals,
    loss: mine.loss,
    sure: mine.sure,
    unsettled: levelOf(mine.loss, bands) > level,
    chance: { played: mine.goal, best: top.goal },
    tricks: { played: mine.tricks, best: top.tricks },
    rule: rule ? { id: rule, kept: allows(played) } : null,
    why: odds.why ?? null,
  };
}
