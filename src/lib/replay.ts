// A board as a sequence of moments: every call and every card, each with the table as it stood
// just before it. The replay screen moves along them. Pure; no DB imports.
import type { Contract, Hands, Seat, Suit, Trick } from "./bridge";
import {
  isSuit,
  nextSeat,
  parseContract,
  parseDeal,
  parsePlay,
  partner,
  sameSide,
  SEATS,
  SUITS,
  toSeatOrNull,
} from "./bridge";
import type { Claim, Hand, Shows } from "./review/info";
import { handHcp, hcp, listCalls } from "./review/info";
import type { DecisionKey } from "./review/prompt";

/** The table just before a card is played. */
export interface Position {
  /** The cards still held. */
  hands: Hands;
  trick: Array<{ seat: Seat; card: string }>;
  won: { declarer: number; defence: number };
  played: Record<Seat, Array<string>>;
  /** Suits a hand has failed to follow. */
  out: Record<Seat, Array<Suit>>;
}

/** What the board is opened for: to read what is said of the decisions, or to play it through. */
export type View = "review" | "replay";

export interface CallMoment {
  kind: "call";
  key: DecisionKey;
  /** 1-based, as the review numbers them. */
  n: number;
  seat: Seat;
  text: string;
  /** The user chose it. */
  own: boolean;
}

export interface CardMoment {
  kind: "card";
  key: DecisionKey;
  n: number;
  trick: number;
  seat: Seat;
  card: string;
  /** The user chose it from more than one legal card. */
  own: boolean;
  legal: Array<string>;
  before: Position;
  /** The tricks won once the card lies on the table. */
  won: Position["won"];
}

export type Moment = CallMoment | CardMoment;

export interface Replay {
  hero: Seat;
  hands: Hands;
  contract: Contract | null;
  declarer: Seat | null;
  dummy: Seat | null;
  /** The user's side declares. */
  declaring: boolean;
  moments: Array<Moment>;
}

export interface ReplayBoard {
  deal: string;
  contract: string | null;
  declarer: string | null;
  auction: string | null;
  play: string | null;
}

const perSeat = <T>(make: () => T): Record<Seat, T> => ({
  N: make(),
  E: make(),
  S: make(),
  W: make(),
});

const copyHands = (h: Hands): Hands => ({
  N: { ...h.N },
  E: { ...h.E },
  S: { ...h.S },
  W: { ...h.W },
});

/** The cards of a trick in the order they were played; it ends where a claim cut it short. */
function order(t: Trick): Array<{ seat: Seat; suit: Suit; rank: string }> {
  const row: Array<{ seat: Seat; suit: Suit; rank: string }> = [];
  for (let k = 0; k < 4; k++) {
    const seat = nextSeat(t.leader, k);
    const card = t.cards[seat];
    if (!card) {
      break;
    }
    row.push({ seat, ...card });
  }
  return row;
}

/** Null when the deal cannot be read. */
export function buildReplay(b: ReplayBoard, hero: Seat): Replay | null {
  const hands = parseDeal(b.deal);
  if (!hands) {
    return null;
  }
  const contract = parseContract(b.contract);
  const declarer = toSeatOrNull(b.declarer);
  const declaring = declarer !== null && sameSide(declarer, hero);
  const dummy = declarer && partner(declarer);
  // On Funbridge the user plays both hands when their side declares.
  const chooses = (seat: Seat) => (declaring ? sameSide(seat, hero) : seat === hero);

  const calls = (listCalls(b.auction)?.calls ?? []).map((c): CallMoment => ({
    kind: "call",
    key: `call:${c.n}`,
    n: c.n,
    seat: c.seat,
    text: c.text,
    own: c.seat === hero,
  }));

  const cards: Array<CardMoment> = [];
  const left = copyHands(hands);
  const played = perSeat<Array<string>>(() => []);
  const out = perSeat<Array<Suit>>(() => []);
  const won = { declarer: 0, defence: 0 };
  if (contract && declarer) {
    parsePlay(b.play, contract.strain).forEach((t, ti) => {
      const row = order(t);
      const then = { ...won };
      if (t.winner) {
        then[sameSide(t.winner, declarer) ? "declarer" : "defence"]++;
      }
      row.forEach(({ seat, suit, rank }, k) => {
        const led = row[0].suit;
        const suits = k > 0 && left[seat][led] !== "" ? [led] : SUITS;
        const legal = suits.flatMap((u) => left[seat][u].split("").map((r) => u + r));
        const n = cards.length + 1;
        cards.push({
          kind: "card",
          key: `card:${n}`,
          n,
          trick: ti + 1,
          seat,
          card: suit + rank,
          own: chooses(seat) && legal.length > 1,
          legal,
          before: {
            hands: copyHands(left),
            trick: row.slice(0, k).map((c) => ({ seat: c.seat, card: c.suit + c.rank })),
            won: { ...won },
            played: { N: [...played.N], E: [...played.E], S: [...played.S], W: [...played.W] },
            out: { N: [...out.N], E: [...out.E], S: [...out.S], W: [...out.W] },
          },
          won: k === 3 ? then : { ...won },
        });
        left[seat][suit] = left[seat][suit].replace(rank, "");
        played[seat].push(suit + rank);
        if (suit !== led && !out[seat].includes(led)) {
          out[seat].push(led);
        }
      });
      Object.assign(won, then);
    });
  }
  return { hero, hands, contract, declarer, dummy, declaring, moments: [...calls, ...cards] };
}

/** The hands the user saw at a moment: dummy comes down after the opening lead. */
export function seen(r: Replay, m: Moment): Array<Seat> {
  if (m.kind === "call" || !r.declarer || !r.dummy) {
    return [r.hero];
  }
  const own = r.declaring ? [r.declarer, r.dummy] : [r.hero];
  return m.n === 1 || own.includes(r.dummy) ? own : [...own, r.dummy];
}

/** What had been learned about the hands still hidden at a moment. */
export function knownAt<T extends Claim>(claims: Array<T>, r: Replay, m: Moment): Array<T> {
  const visible = seen(r, m);
  return claims.filter(
    (c) =>
      !visible.includes(c.seat) &&
      (c.phase === "auction" ? m.kind === "card" || c.n < m.n : m.kind === "card" && c.n < m.n),
  );
}

/** The cards a hidden hand cannot have held, as far as the user could see at a moment. */
export function goneAt(r: Replay, m: Moment, seat: Seat): Array<string> {
  if (m.kind === "call") {
    return [];
  }
  const visible = seen(r, m);
  return SEATS.flatMap((s) =>
    s === seat
      ? []
      : visible.includes(s)
        ? SUITS.flatMap((u) => r.hands[s][u].split("").map((c) => u + c))
        : m.before.played[s],
  );
}

/** The cards the user had not seen yet at a moment: the hidden hands between them. */
export function unseenAt(r: Replay, m: Moment): Hand {
  const visible = seen(r, m);
  const hands = m.kind === "card" ? m.before.hands : r.hands;
  const of = (u: Suit) =>
    "AKQJT98765432"
      .split("")
      .filter((c) => SEATS.some((s) => !visible.includes(s) && hands[s][u].includes(c)))
      .join("");
  return { S: of("S"), H: of("H"), D: of("D"), C: of("C") };
}

type Range = [number, number];

/** Where two ranges meet; the second when they do not: it was learned knowing more. */
const both = (a: Range, b: Range): Range => {
  const lo = Math.max(a[0], b[0]);
  const hi = Math.min(a[1], b[1]);
  return lo <= hi ? [lo, hi] : b;
};

/** What a claim says of the points or of one suit: outright, and as wide as its alternatives go. */
function rangesIn(shows: Shows, of: (s: Shows) => Range | undefined): Array<Range> {
  const own = of(shows);
  const each = (shows.either ?? []).map(of);
  const some = each.flatMap((x) => (x ? [x] : []));
  return [
    ...(own ? [own] : []),
    ...(some.length > 0 && some.length === each.length
      ? [[Math.min(...some.map((x) => x[0])), Math.max(...some.map((x) => x[1]))] satisfies Range]
      : []),
  ];
}

/** The range of a hand's points and lengths as dealt. */
export interface Bounds {
  hcp: Range;
  length: Record<Suit, Range>;
}

/** Narrows ranges whose values add up to `total` by one another; false when they cannot. */
function settle(ranges: Array<Range>, total: number): boolean {
  const lows = ranges.reduce((n, x) => n + x[0], 0);
  const highs = ranges.reduce((n, x) => n + x[1], 0);
  for (const x of ranges) {
    const [lo, hi] = x;
    x[0] = Math.max(lo, total - (highs - hi));
    x[1] = Math.min(hi, total - (lows - lo));
  }
  return ranges.every((x) => x[0] <= x[1]);
}

/** Narrows the hidden hands by what they have to add up to; false when they cannot. */
function balance(all: Array<Bounds>, cards: Record<Suit, number>, points: number): boolean {
  // Each round can only narrow, and by whole cards: a few are enough.
  for (let k = 0; k < 6; k++) {
    if (
      !SUITS.every((u) =>
        settle(
          all.map((b) => b.length[u]),
          cards[u],
        ),
      ) ||
      !all.every((b) => settle(Object.values(b.length), 13)) ||
      !settle(
        all.map((b) => b.hcp),
        points,
      )
    ) {
      return false;
    }
  }
  return true;
}

/**
 * What could be told of the hidden hands at a moment, without any guess: from the cards seen and
 * counted, and from what the claims show. Where the claims cannot all hold, from the cards alone.
 */
export function boundsAt(r: Replay, m: Moment, claims: Array<Claim>): Map<Seat, Bounds> {
  const visible = seen(r, m);
  const seats = SEATS.filter((s) => !visible.includes(s));
  const unseen = unseenAt(r, m);
  const spent = (s: Seat, u: Suit) =>
    m.kind === "card" ? m.before.played[s].filter((c) => suitOf(c) === u) : [];
  const total = (u: Suit) => 13 - visible.reduce((n, s) => n + r.hands[s][u].length, 0);
  const cards = { S: total("S"), H: total("H"), D: total("D"), C: total("C") };
  const points = 40 - visible.reduce((n, s) => n + handHcp(r.hands[s]), 0);

  const counted = (s: Seat): Bounds => {
    const left = 13 - (m.kind === "card" ? m.before.played[s].length : 0);
    const of = (u: Suit): Range => {
      const n = spent(s, u).length;
      const out = m.kind === "card" && m.before.out[s].includes(u);
      return [n, out ? n : n + Math.min(left, unseen[u].length)];
    };
    const shown = SUITS.reduce(
      (n, u) =>
        n +
        hcp(
          spent(s, u)
            .map((c) => c.slice(1))
            .join(""),
        ),
      0,
    );
    return { hcp: [shown, 37], length: { S: of("S"), H: of("H"), D: of("D"), C: of("C") } };
  };
  const known = knownAt(claims, r, m);
  const told = (s: Seat): Bounds => {
    const b = counted(s);
    // What the claims come to by themselves; the cards seen are certain and go before them.
    const said: Bounds = {
      hcp: [0, 37],
      length: { S: [0, 13], H: [0, 13], D: [0, 13], C: [0, 13] },
    };
    const gone = goneAt(r, m, s);
    for (const { shows } of known.filter((c) => c.seat === s)) {
      for (const range of rangesIn(shows, (x) => x.hcp)) {
        said.hcp = both(said.hcp, range);
      }
      for (const u of SUITS) {
        const ranges = rangesIn(shows, (x) => x.length?.[u]);
        if (shows.balanced) {
          ranges.push([2, 5]);
        }
        if (shows.holding?.suit === u) {
          const lengths = shows.holding.anyOf
            .filter((h) => !h.split("").some((c) => gone.includes(u + c)))
            .map((h) => h.length);
          if (lengths.length > 0) {
            ranges.push([Math.min(...lengths), Math.max(...lengths)]);
          }
        }
        for (const range of ranges) {
          said.length[u] = both(said.length[u], range);
        }
      }
    }
    b.hcp = both(said.hcp, b.hcp);
    for (const u of SUITS) {
      b.length[u] = both(said.length[u], b.length[u]);
    }
    return b;
  };

  let all = seats.map(told);
  if (!balance(all, cards, points)) {
    all = seats.map(counted);
    balance(all, cards, points);
  }
  return new Map(seats.map((s, i) => [s, all[i]]));
}

/** The four seats as they are drawn, the user's at the bottom. */
export interface Places {
  top: Seat;
  right: Seat;
  bottom: Seat;
  left: Seat;
}
export const placesFrom = (hero: Seat): Places => ({
  bottom: hero,
  left: nextSeat(hero),
  top: nextSeat(hero, 2),
  right: nextSeat(hero, 3),
});

export const suitOf = (card: string): Suit => {
  const s = card[0];
  return isSuit(s) ? s : "S";
};
