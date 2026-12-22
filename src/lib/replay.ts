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
import type { Claim, Shows } from "./review/info";
import { listCalls } from "./review/info";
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
        });
        left[seat][suit] = left[seat][suit].replace(rank, "");
        played[seat].push(suit + rank);
        if (suit !== led && !out[seat].includes(led)) {
          out[seat].push(led);
        }
      });
      if (t.winner) {
        won[sameSide(t.winner, declarer) ? "declarer" : "defence"]++;
      }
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

/** Where two ranges meet; the second when they do not: it was learned knowing more. */
const both = (a: [number, number] | undefined, b: [number, number]): [number, number] => {
  const lo = Math.max(a?.[0] ?? 0, b[0]);
  const hi = Math.min(a?.[1] ?? 40, b[1]);
  return lo <= hi ? [lo, hi] : b;
};

/**
 * What claims about one hand come to together: the narrowest range of its points and lengths.
 * Lengths that say little (no more than five, say) are left out. Null when nothing is left.
 */
export function gist(claims: Array<Claim>): Shows | null {
  const all: Shows & { length: NonNullable<Shows["length"]> } = { length: {} };
  for (const { shows } of claims) {
    if (shows.hcp) {
      all.hcp = both(all.hcp, shows.hcp);
    }
    if (shows.balanced) {
      all.balanced = true;
    }
    for (const u of SUITS) {
      const range = shows.length?.[u];
      if (range) {
        all.length[u] = both(all.length[u], range);
      }
    }
  }
  for (const u of SUITS) {
    const range = all.length[u];
    if (range && range[0] < 4 && range[1] > 3) {
      delete all.length[u];
    }
  }
  return all.hcp || all.balanced || Object.keys(all.length).length > 0 ? all : null;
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
