// Odds for each decision in the play: deals are drawn that agree with what the user knew then,
// and every legal card is played out double dummy on each of them. The cards are compared by what
// their results are worth against a field at the board's scoring (field.ts). How the hidden cards really lay is never used. The solver is passed in, so
// this runs in the browser worker and in tests.
import type { Seat, Suit } from "../bridge";
import { nextSeat, SUITS } from "../bridge";
import type { Counted, Scored, Unit } from "../score";
import { COUNTED_IN, contractScore, isVulnerable } from "../score";
import type { PlaySolver } from "./dd";
import type { Deal, Drawn } from "./draw";
import { drawer, empty } from "./draw";
import { fieldAround, worthIn } from "./field";
import type { Certainty, Hand, Info, View } from "./info";
import { CONFIDENCE, handHcp } from "./info";
import type { Agreement } from "./leads";
import type { Mean } from "./sample";
import { lookLikeness, meanOf, placeOf, sampler } from "./sample";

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
  /**
   * What `loss` and `sure` count. Odds computed before there was a field have the scoring's, and
   * those before the scoring was used none: tricks.
   */
  unit?: Counted | Scored;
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
 * contract put at risk 3 to 10, a game or a doubled penalty given away 5 and more. Against a field
 * a trick given up for certain is about 20% of the matchpoints.
 */
export interface Bands {
  fine: number;
  mistake: number;
}
export const BANDS: Record<Unit, Bands & { medium: number; large: number }> = {
  imp: { fine: 0.3, mistake: 1.5, medium: 2, large: 5 },
  mp: { fine: 0.05, mistake: 0.25, medium: 0.15, large: 0.5 },
  pct: { fine: 0.02, mistake: 0.08, medium: 0.05, large: 0.2 },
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

// While the sampling error leaves the played card's verdict open, up to this many times the
// deals asked for are drawn.
const MAX_GROWTH = 4;
// Deals drawn for each one solved: those are chosen that stand for all of them (sample.ts).
const OTHERS = 10;
// With this many cards left or fewer all are solved, which takes less time than to choose.
const FEW = 6;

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

/**
 * Called between the deals: the server lets other requests have a turn, and its clock only moves on
 * when it does.
 */
export type Pause = () => Promise<void>;

interface Ranked {
  options: Odds["options"];
  /** What each card gives up against the best one on each deal. */
  given: Map<string, Array<number>>;
}

/**
 * The choices of a decision best first, from the result of each on each deal (the user's side's
 * tricks or its score: more is better). The best one gives up least against the best result of
 * each deal; every choice is then set against it deal by deal.
 */
export function rankCards(
  per: Map<string, Array<number>>,
  /** What the first result gains against the second on a deal. */
  gain: (first: number, second: number, deal: number) => number,
  /** The result that reaches the user's goal. */
  need: number,
  mean: Mean = meanOf,
): Ranked {
  const n = per.values().next().value?.length ?? 0;
  const cards = [...per].map(([card, won]) => ({
    card,
    won,
    tricks: mean(won).mean,
  }));
  const top = Array.from({ length: n }, (_, d) => Math.max(...cards.map((c) => c.won[d])));
  const versus = (best: Array<number>) =>
    cards.map((c) => {
      const given = c.won.map((x, d) => gain(best[d], x, d));
      return { ...c, given, ...mean(given) };
    });
  let rows = versus(top);
  // Being set against another card is not always transitive: a card that still beats the best
  // one becomes the best.
  for (let step = 0; step < 4; step++) {
    const best = rows.reduce((x, y) => (y.mean < x.mean ? y : x));
    if (step > 0 && best.mean >= 0) {
      break;
    }
    rows = versus(best.won);
  }
  rows.sort((x, y) => x.mean - y.mean || y.tricks - x.tricks);
  return {
    options: rows.map((r) => ({
      card: r.card,
      tricks: r.tricks,
      goal: Math.min(1, Math.max(0, mean(r.won.map((w) => (w >= need ? 1 : 0))).mean)),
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

/** What each number of declarer's tricks is worth on a deal, all four hands as dealt. */
function valuer(
  solver: PlaySolver,
  info: Pick<Info, "contract" | "declarer" | "declaring" | "vulnerable">,
  unit: Counted,
) {
  const { contract, declarer, declaring } = info;
  const { strain } = contract;
  const vulnerable = isVulnerable(info.vulnerable, declarer);
  const scores = Array.from(
    { length: 14 },
    (_, tricks) => (declaring ? 1 : -1) * contractScore(contract, vulnerable, tricks),
  );
  const start = { trump: strain === "NT" ? null : strain, leader: nextSeat(declarer) };
  return (hands: Record<Seat, Hand>) =>
    worthIn(fieldAround(strain, 13 - solver.leaderEstimate({ ...start, hands })), scores, unit);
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
  const { more, handsOf, lookOf } = drawer(
    view,
    info.claims,
    confidence,
    mulberry(hash(`${info.key}#${view.n}`)),
  );
  const trump = info.contract.strain === "NT" ? null : info.contract.strain;
  const need = info.declaring ? info.contract.level + 6 : 8 - info.contract.level;
  const have = info.declaring ? view.won.declarer : view.won.defence;
  const trick = view.sofar.map((p) => p.card);
  const counted = COUNTED_IN[unit];
  const valueOf = valuer(solver, info, counted);
  // The hands on view as dealt: with the cards they have played.
  const dealt: Record<Seat, Hand> = { N: empty(), E: empty(), S: empty(), W: empty() };
  for (const v of view.visible) {
    dealt[v.seat] = { ...v.hand };
  }
  for (const { seat, card } of info.cards.slice(0, view.n - 1)) {
    const suit = SUITS.find((u) => u === card[0]);
    if (suit && view.visible.some((v) => v.seat === seat)) {
      dealt[seat][suit] += card[1];
    }
  }
  const played = info.cards[view.n - 1]?.card;

  const drawn: Array<Array<Drawn>> = [];
  // Per card: the user's side's tricks on each deal drawn.
  const per = new Map<string, Array<number>>();
  /** Per deal: what declarer's tricks are worth. */
  const worth: Array<Array<number>> = [];
  const gain = (first: number, second: number, deal: number) =>
    info.declaring
      ? worth[deal][first] - worth[deal][second]
      : worth[deal][13 - first] - worth[deal][13 - second];
  let loose = 0;
  let mean: Mean = meanOf;
  // With two hidden hands, deals that stand for many that fit are solved.
  const fitting: Array<Deal> = [];
  const most = OTHERS * deals * MAX_GROWTH;
  const sample = sampler(lookLikeness(most), most, placeOf);
  const next = (batch: number) => {
    if (view.hidden.length !== 2) {
      return more(batch);
    }
    const others = more(OTHERS * batch);
    if (view.hidden[0].left <= FEW) {
      return others;
    }
    fitting.push(...others);
    sample.add(others.map(lookOf));
    const found = sample.choose(batch);
    mean = sample.mean();
    return found.map((i) => fitting[i]);
  };
  const grow = async (batch: number) => {
    for (const deal of next(batch)) {
      const hands = handsOf(deal);
      loose += deal.loose ? 1 : 0;
      await pause?.();
      const all: Record<Seat, Hand> = { N: empty(), E: empty(), S: empty(), W: empty() };
      for (const v of view.visible) {
        all[v.seat] = v.hand;
      }
      view.hidden.forEach((h, i) => {
        all[h.seat] = hands[i].left;
      });
      const [first] = per.values();
      const near = first && Math.round(first.reduce((sum, w) => sum + w, 0) / first.length) - have;
      const position = { trump, leader: view.leader, trick, hands: all };
      for (const [card, won] of solver.cardTricks(position, near)) {
        const list = per.get(card);
        if (list) {
          list.push(have + won);
        } else {
          per.set(card, [have + won]);
        }
      }
      drawn.push(hands);
      view.hidden.forEach((h, i) => {
        dealt[h.seat] = hands[i].dealt;
      });
      worth.push(valueOf(dealt));
    }
    return rankCards(per, gain, need, mean);
  };
  // More deals are drawn while the sampling error leaves the played card's verdict open.
  let ranked = await grow(deals);
  let mine = ranked.options.find((o) => o.card === played);
  while (
    mine &&
    drawn.length < deals * MAX_GROWTH &&
    levelOf(mine.loss, BANDS[counted]) !== levelOf(mine.sure, BANDS[counted])
  ) {
    ranked = await grow(drawn.length);
    mine = ranked.options.find((o) => o.card === played);
  }

  const n = drawn.length;
  const best = ranked.options[0];
  const whyOf = (o: Odds["options"][number]) =>
    o.card !== best.card && levelOf(o.loss, BANDS[counted]) > 0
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
    unit: counted,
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
    const n = v.hidden.length > 2 ? Math.ceil(deals / 2) : deals;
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
