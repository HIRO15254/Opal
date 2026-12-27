// Deals of the cards a player cannot see that agree with what is known of them. Pure.
import type { Suit } from "../bridge";
import { SUITS } from "../bridge";
import type { Certainty, Claim, Hand, Shows, View } from "./info";
import { loosened } from "./info";
import { ORDER } from "./leads";
import { looker } from "./sample";

const LOW = "23456789TJQKA";
// For three hidden hands: shuffles tried per decision before the claims are dropped, and per set of
// claims taken as true.
const MAX_TRIES = 1_500_000;
const PER_BELIEF = 20_000;
// For two: sets of claims refused, as they do not go together or hardly, before one is settled on.
const MAX_REFUSED = 500;

export const empty = (): Hand => ({ S: "", H: "", D: "", C: "" });

export interface Drawn {
  /** The cards a hidden hand still holds, and the hand as dealt. */
  left: Hand;
  dealt: Hand;
}

// A hand counted in one integer, so that a card is dealt by one addition: four bits for the length
// of each suit, and the points above them.
const POINTS = 16;
const lengthIn = (count: number, suit: number) => (count >> (4 * suit)) & 15;
/** Hands by their lengths, then by their points. */
const orderOf = (count: number) =>
  SUITS.reduce((n, _, i) => 16 * n + lengthIn(count, i), 0) * 64 + (count >> POINTS);
const sizeOf = (count: number) => SUITS.reduce((n, _, i) => n + lengthIn(count, i), 0);
const worth = (suit: number, rank: string) =>
  (1 << (4 * suit)) + ((LOW.indexOf(rank) > 8 ? LOW.indexOf(rank) - 8 : 0) << POINTS);

/** A claim that a hidden hand was dealt a suit as one of these holdings (bitsOf). */
interface Asked {
  owner: number;
  suit: number;
  anyOf: Set<number>;
}
/** What `fits` (info.ts) says of a claim, for a hand counted in one integer. `holds` answers one of
 * the claims of a holding `asked`: only used when all else fits. */
type Check = (count: number, holds: (at: number) => boolean) => boolean;
function checker(s: Shows, owner: number, asked: Array<Asked>): Check {
  const [low, high] = s.hcp ?? [0, 40];
  const lengths = SUITS.flatMap((u, i) => {
    const range = s.length?.[u];
    return range ? [{ i, low: range[0], high: range[1] }] : [];
  });
  const compare = (s.compare ?? []).map(([x, op, y]) => ({
    x: SUITS.indexOf(x),
    y: SUITS.indexOf(y),
    least: op === ">" ? 1 : 0,
    most: op === "=" ? 0 : 13,
  }));
  const either = s.either?.map((x) => checker(x, owner, asked));
  const holding = s.holding
    ? asked.push({
        owner,
        suit: SUITS.indexOf(s.holding.suit),
        anyOf: new Set(s.holding.anyOf.map(bitsOf)),
      }) - 1
    : -1;
  return (count, holds) => {
    const points = count >> POINTS;
    if (points < low || points > high) {
      return false;
    }
    for (const r of lengths) {
      const n = lengthIn(count, r.i);
      if (n < r.low || n > r.high) {
        return false;
      }
    }
    if (s.balanced) {
      let doubletons = 0;
      for (let i = 0; i < 4; i++) {
        const n = lengthIn(count, i);
        doubletons += n === 2 ? 1 : n < 2 ? 2 : 0;
      }
      if (doubletons > 1) {
        return false;
      }
    }
    for (const c of compare) {
      const more = lengthIn(count, c.x) - lengthIn(count, c.y);
      if (more < c.least || more > c.most) {
        return false;
      }
    }
    if (either && !either.some((x) => x(count, holds))) {
      return false;
    }
    return holding < 0 || holds(holding);
  };
}

/** The ranks of a holding, one bit each. */
const bitsOf = (ranks: string) =>
  ranks.split("").reduce((bits, r) => bits | (1 << LOW.indexOf(r)), 0);

type Hidden = Pick<View, "unseen" | "hidden" | "claims">;
interface Unseen {
  suit: Suit;
  /** The suit's place in SUITS. */
  i: number;
  rank: string;
  count: number;
}
/** A claim about a hidden hand: `owner` is its place in the view. */
interface About {
  owner: number;
  certainty: Certainty;
  strict: Check;
  loose: Check;
}
interface Table {
  unseen: Array<Unseen>;
  /** The cards of the hidden hands already seen, and the same counted. */
  shown: Array<Hand>;
  begun: Array<number>;
  about: Array<About>;
  asked: Array<Asked>;
  confidence: Record<Certainty, number>;
  rand: () => number;
}
/** A deal of the unseen cards. */
export interface Deal {
  /** The owner of each unseen card. */
  owners: Uint8Array;
  /** Whether the claims were given up. */
  loose: boolean;
}
/** Draws as many deals as asked for. */
type Dealer = (deals: number) => Array<Deal>;

/**
 * Draws deals of the unseen cards to the hidden hands, as many as asked for at each call of `more`.
 * Each claim is taken as true with its confidence, otherwise as nearly true (loosened), and the
 * deals fit; cards seen always hold. `loose` are the deals for which the claims could not all be
 * met. `handsOf` gives the hidden hands of a deal and `lookOf` how it compares with others, which
 * is only of use with two hidden hands. The deals come in random order.
 */
export function drawer(
  view: Hidden,
  claims: Array<Claim>,
  confidence: Record<Certainty, number>,
  rand: () => number,
) {
  const unseen = SUITS.flatMap((suit, i) =>
    ORDER.split("").flatMap((rank) =>
      view.unseen.includes(suit + rank) ? [{ suit, i, rank, count: worth(i, rank) }] : [],
    ),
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
  const asked: Array<Asked> = [];
  const table: Table = {
    unseen,
    shown,
    begun: shown.map((hand) =>
      SUITS.reduce((n, u, i) => hand[u].split("").reduce((m, r) => m + worth(i, r), n), 0),
    ),
    about: claims.flatMap((claim): Array<About> => {
      const owner = view.hidden.findIndex((h) => h.seat === claim.seat);
      return owner >= 0 && view.claims.includes(claim.id)
        ? [
            {
              owner,
              certainty: claim.certainty,
              strict: checker(claim.shows, owner, asked),
              loose: checker(loosened(claim.shows), owner, asked),
            },
          ]
        : [];
    }),
    asked,
    confidence,
    rand,
  };

  const handsOf = ({ owners }: Deal): Array<Drawn> =>
    shown.map((seen, owner) => {
      const left = empty();
      unseen.forEach((c, j) => {
        if (owners[j] === owner) {
          left[c.suit] += c.rank;
        }
      });
      const all = empty();
      for (const suit of SUITS) {
        const both = left[suit] + seen[suit];
        all[suit] = seen[suit]
          ? ORDER.split("")
              .filter((r) => both.includes(r))
              .join("")
          : both;
      }
      return { left, dealt: all };
    });
  const look = looker(unseen);
  return {
    more: view.hidden.length === 2 ? counted(view, table) : shuffled(view, table),
    handsOf,
    lookOf: ({ owners }: Deal) => look(owners),
  };
}

/** Shuffles the cards out until they fit: for three hidden hands, which are too many to count. */
function shuffled(view: Hidden, table: Table): Dealer {
  const { unseen, shown, begun, about, asked, confidence, rand } = table;
  const owners = Uint8Array.from(
    view.hidden.flatMap((h, i) => Array.from({ length: h.left }, () => i)),
  );
  const cards = owners.length;
  const counts = Int32Array.from(unseen, (c) => c.count);
  // Per card, the hands that cannot hold it, one bit each.
  const barred = Uint8Array.from(unseen, (c) =>
    view.hidden.reduce((bits, h, i) => bits | (h.out.includes(c.suit) ? 1 << i : 0), 0),
  );
  const dealt = new Int32Array(view.hidden.length);
  const holds = (at: number) => {
    const { owner, suit, anyOf } = asked[at];
    let bits = bitsOf(shown[owner][SUITS[suit]]);
    for (let j = 0; j < cards; j++) {
      if (owners[j] === owner && unseen[j].i === suit) {
        bits += bitsOf(unseen[j].rank);
      }
    }
    return anyOf.has(bits);
  };
  /** Whether no hand got a suit it has none of. */
  const attempt = (): boolean => {
    for (let i = cards - 1; i > 0; i--) {
      const j = Math.floor(rand() * (i + 1));
      const owner = owners[i];
      owners[i] = owners[j];
      owners[j] = owner;
    }
    for (let i = 0; i < dealt.length; i++) {
      dealt[i] = begun[i];
    }
    let wrong = 0;
    for (let j = 0; j < cards; j++) {
      const owner = owners[j];
      dealt[owner] += counts[j];
      wrong |= barred[j] >> owner;
    }
    return (wrong & 1) === 0;
  };
  let tries = 0;
  const next = () => {
    for (;;) {
      const strict = tries < MAX_TRIES;
      const on = strict
        ? about.map((x) => ({
            owner: x.owner,
            check: rand() < confidence[x.certainty] ? x.strict : x.loose,
          }))
        : [];
      for (let k = 0; k < PER_BELIEF; k++) {
        tries++;
        if (attempt() && on.every((x) => x.check(dealt[x.owner], holds))) {
          return { owners: owners.slice(), loose: !strict };
        }
      }
    }
  };
  return (deals) => Array.from({ length: deals }, next);
}

/** The cards of a suit the first of two hidden hands may get that count the same. */
interface Part {
  count: number;
  /** Which of the claims of a holding are met, one bit each. */
  met: number;
  /** Each way to choose them, one bit per unseen card of the suit. */
  ways: Array<number>;
}

/** How a claim is taken in a deal. */
const STRICT = 0;
const LOOSE = 1;
const DROPPED = 2;

/**
 * Two hidden hands: one gets what the other does not, so the ways to deal the cards are counted
 * by length and points instead of shuffling until they fit. Every deal that fits is as likely as
 * any other, also when they are few among millions. The deals are taken at even steps from the
 * list of all of them, alike ones side by side: they stand for the list better than as many drawn
 * at random, and the solver makes use of the deal before.
 */
function counted(view: Hidden, table: Table): Dealer {
  const { unseen, shown, begun, about, asked, confidence, rand } = table;
  const [first, second] = view.hidden;
  const suits = SUITS.map((_, i) => unseen.filter((c) => c.i === i));
  const parts = suits.map((cards, i): Array<Part> => {
    const all = (1 << cards.length) - 1;
    const questions = asked.flatMap((q, at) =>
      q.suit === i ? [{ ...q, at, seen: bitsOf(shown[q.owner][SUITS[i]]) }] : [],
    );
    const found = new Map<string, Part>();
    const from = second.out.includes(SUITS[i]) ? all : 0;
    const to = first.out.includes(SUITS[i]) ? 0 : all;
    for (let way = from; way <= to; way++) {
      let count = 0;
      let bits = 0;
      let others = 0;
      cards.forEach((c, j) => {
        if (way & (1 << j)) {
          count += c.count;
          bits += bitsOf(c.rank);
        } else {
          others += bitsOf(c.rank);
        }
      });
      const met = questions.reduce(
        (m, q) => m | (q.anyOf.has(q.seen | (q.owner === 0 ? bits : others)) ? 1 << q.at : 0),
        0,
      );
      const key = `${count} ${met}`;
      const part = found.get(key);
      if (part) {
        part.ways.push(way);
      } else {
        found.set(key, { count, met, ways: [way] });
      }
    }
    return [...found.values()];
  });

  // Two suits at a time, and the two halves put together: what the hand gets of all four counts
  // the same for every deal of a cell.
  interface Half {
    count: number;
    met: number;
    ways: number;
    from: Array<[Part, Part]>;
  }
  const halfOf = (i: number): Array<Half> => {
    const found = new Map<string, Half>();
    for (const a of parts[i]) {
      for (const b of parts[i + 1]) {
        const count = a.count + b.count;
        const met = a.met | b.met;
        const key = `${count} ${met}`;
        const half = found.get(key) ?? { count, met, ways: 0, from: [] };
        half.ways += a.ways.length * b.ways.length;
        half.from.push([a, b]);
        found.set(key, half);
      }
    }
    return [...found.values()];
  };
  const majors = halfOf(0);
  // By how many cards they are.
  const minors = Array.from({ length: first.left + 1 }, (): Array<Half> => []);
  for (const half of halfOf(2)) {
    minors[sizeOf(half.count)]?.push(half);
  }
  const cells = majors
    .flatMap((a) =>
      (minors[first.left - sizeOf(a.count)] ?? []).map((b) => ({ a, b, ways: a.ways * b.ways })),
    )
    .sort((x, y) => orderOf(x.a.count + x.b.count) - orderOf(y.a.count + y.b.count));
  const unseenCount = unseen.reduce((n, c) => n + c.count, 0);
  /** Whether a claim holds in each cell, by how it is taken; worked out when it is first needed. */
  const holding = about.map((x) =>
    [x.strict, x.loose].map((check) => {
      let known: Uint8Array | null = null;
      return () =>
        (known ??= Uint8Array.from(cells, ({ a, b }) => {
          const mine = a.count + b.count;
          const met = a.met | b.met;
          const count = begun[x.owner] + (x.owner === 0 ? mine : unseenCount - mine);
          return check(count, (at) => (met & (1 << at)) !== 0) ? 1 : 0;
        }));
    }),
  );
  /** The cells that fit the claims taken so, with the number of deals up to each. */
  interface Fitting {
    at: Array<number>;
    upTo: Array<number>;
    ways: number;
  }
  const known = new Map<string, Fitting>();
  const fitting = (taken: Array<number>): Fitting => {
    const key = taken.join("");
    const before = known.get(key);
    if (before) {
      return before;
    }
    const must = taken.flatMap((how, i) => (how === DROPPED ? [] : [holding[i][how]()]));
    const found: Fitting = { at: [], upTo: [], ways: 0 };
    cells.forEach((cell, i) => {
      if (must.every((m) => m[i] === 1)) {
        found.ways += cell.ways;
        found.at.push(i);
        found.upTo.push(found.ways);
      }
    });
    known.set(key, found);
    return found;
  };
  // Shuffles, also those that give a hand a suit it is out of.
  let shuffles = 1;
  for (let i = 1; i <= first.left; i++) {
    shuffles *= (second.left + i) / i;
  }
  /** Every claim nearly true, without those that go against the surer ones. */
  const compatible = () => {
    const taken = about.map(() => DROPPED);
    const surest = [...about.keys()].sort(
      (x, y) => confidence[about[y].certainty] - confidence[about[x].certainty],
    );
    for (const i of surest) {
      taken[i] = LOOSE;
      if (fitting(taken).ways === 0) {
        taken[i] = DROPPED;
      }
    }
    return taken;
  };

  /** One of the deals that fit, by its place among them. */
  const dealAt = ({ at, upTo }: Fitting, place: number) => {
    let low = 0;
    let high = at.length - 1;
    while (low < high) {
      const middle = (low + high) >> 1;
      if (upTo[middle] > place) {
        high = middle;
      } else {
        low = middle + 1;
      }
    }
    const { a, b, ways } = cells[at[low]];
    let left = Math.max(0, Math.floor(place - upTo[low] + ways));
    const chosen: Array<number> = [];
    const take = (half: Half, within: number) => {
      let rest = within;
      const [x, y] =
        half.from.find(([p, q]) => {
          const size = p.ways.length * q.ways.length;
          if (rest < size) {
            return true;
          }
          rest -= size;
          return false;
        }) ?? half.from[0];
      chosen.push(x.ways[Math.floor(rest / y.ways.length)], y.ways[rest % y.ways.length]);
    };
    take(a, Math.floor(left / b.ways));
    left %= b.ways;
    take(b, left);
    const owners = new Uint8Array(unseen.length);
    let j = 0;
    chosen.forEach((way, i) => {
      for (let k = 0; k < suits[i].length; k++) {
        owners[j++] = way & (1 << k) ? 0 : 1;
      }
    });
    return owners;
  };

  let refused = 0;
  // Of the claims refused, those that the most deals fit.
  let rare: Fitting | null = null;
  let rest: Fitting | null = null;
  const next = (): Fitting => {
    while (refused < MAX_REFUSED) {
      const taken = about.map((x) => (rand() < confidence[x.certainty] ? STRICT : LOOSE));
      const fit = fitting(taken);
      // As likely as finding one in so many shuffles: claims that hardly go together count less.
      if (rand() < 1 - (1 - fit.ways / shuffles) ** PER_BELIEF) {
        return fit;
      }
      if (fit.ways > (rare?.ways ?? 0)) {
        rare = fit;
      }
      refused++;
    }
    rest ??= rare ?? fitting(compatible());
    return rest;
  };
  return (deals) => {
    const times = new Map<Fitting, number>();
    for (let i = 0; i < deals; i++) {
      const fit = next();
      times.set(fit, (times.get(fit) ?? 0) + 1);
    }
    // Evenly over the deals that fit, which lie from the shortest and weakest hand on.
    const all = [...times].flatMap(([fit, n]) => {
      const from = rand();
      const loose = fit === rest && !rare;
      return Array.from({ length: n }, (_, i) => ({
        owners: dealAt(fit, ((i + from) / n) * fit.ways),
        loose,
      }));
    });
    for (let i = all.length - 1; i > 0; i--) {
      const j = Math.floor(rand() * (i + 1));
      [all[i], all[j]] = [all[j], all[i]];
    }
    return all;
  };
}
