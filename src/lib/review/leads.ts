// Carding agreements as functions of a suit holding: SAYC for the user's side, the French ones for
// Funbridge's robots in East-West. They check the user's own cards and turn a hidden hand's lead
// into what that hand can hold. Ranks run high to low; rule ids are those of SAYC's rules.
import type { Seat, Suit } from "../bridge";
import { isSuit, partner, sameSide, SUITS } from "../bridge";
import type { Hand } from "./info";

export const ORDER = "AKQJT98765432";

const touching = (a: string, b: string) => ORDER.indexOf(b) - ORDER.indexOf(a) === 1;
const honor = (r: string) => ORDER.indexOf(r) <= 4; // ten or higher

/** An agreed lead: the rank, and the id of the rule that picks it. */
export interface Lead {
  rank: string;
  rule: string;
}

/** The agreed card to lead from a holding, once the suit is chosen. */
export function leadFrom(holding: string, suitContract: boolean): Lead {
  const [a, b, c] = holding;
  if (holding.length <= 2) {
    return { rank: a, rule: "L6" };
  }
  // Top of touching honors. From four or more against notrump the third card must back them up.
  const backed = holding.length === 3 || ORDER.indexOf(c) - ORDER.indexOf(b) <= 2;
  if (honor(a) && touching(a, b) && (suitContract || backed)) {
    return { rank: a, rule: "L4" };
  }
  // Top of an interior sequence: AQJ, KJT, AJT, KT9.
  if (honor(a) && honor(b) && touching(b, c)) {
    return { rank: b, rule: "L5" };
  }
  if (holding.length === 3) {
    // Low from an honor; from three low cards, low against a suit and high against notrump.
    return { rank: honor(a) || suitContract ? c : a, rule: "L3" };
  }
  // Fourth best with an honor, second highest without.
  return honor(a) ? { rank: holding[3], rule: "L1" } : { rank: b, rule: "L2" };
}

/**
 * The card Funbridge's robots lead in East-West (the French Federation's rules): fourth best
 * against notrump, "pair-impair" (count) against a suit.
 */
export function frenchLeadFrom(holding: string, suitContract: boolean): string {
  const [a, b, c] = holding;
  const n = holding.length;
  if (n <= 2) {
    // The king from AK doubleton against a suit, so that partner does not wait for a third round.
    return suitContract && holding === "AK" ? "K" : a;
  }
  const backed = n === 3 || ORDER.indexOf(c) - ORDER.indexOf(b) <= 2;
  if (honor(a) && touching(a, b) && (suitContract || backed)) {
    return a;
  }
  if (honor(a) && honor(b) && touching(b, c)) {
    return b;
  }
  if (!suitContract) {
    // From three headed by an honor the middle card; from small cards the highest, or the second.
    if (n === 3) {
      return honor(a) ? b : a;
    }
    return honor(a) ? holding[3] : b;
  }
  if (n % 2 === 1) {
    return holding[n - 1];
  }
  // Four: third best with an honor, second without. Six or more: fifth with an honor, else third.
  if (n === 4) {
    return honor(a) ? c : b;
  }
  return honor(a) ? holding[4] : c;
}

/** The agreed card when returning partner's suit: top of two left, else the original fourth best. */
export const returnFrom = (left: string) => (left.length <= 2 ? left[0] : left[2]);

/** A carding agreement on one suit: the legal cards it allows ("S2"); the others break it. */
export interface Agreement {
  suit: Suit;
  allowed: Array<string>;
  /** The rule's id among SAYC's rules. */
  rule: string;
}

/** The carding agreements on a defender's card, and whether it may be an attitude signal. */
export interface Carding {
  agreements: Array<Agreement>;
  attitude: boolean;
}

// The ranks of `held` worth the same as its highest: no rank between them is still out.
function topEquals(held: string, gone: string): string {
  let group = held[0];
  for (const r of ORDER.slice(ORDER.indexOf(held[0]) + 1)) {
    if (held.includes(r)) {
      group += r;
    } else if (!gone.includes(r)) {
      break;
    }
  }
  return group;
}

/**
 * The carding agreements on a defender's card. On lead: the agreed card in each suit not led yet
 * (L…) and in partner's suit when returning it (D1). Third on partner's lead with equal honors
 * that win the trick: the lowest of them (D2). Following to declarer's first round of a side suit
 * with small cards only: count (D3). `attitude`: third on partner's lead or discarding, a card
 * that does not try to win is an attitude signal (D4), which needs judgement and is left to the
 * review.
 */
export function agreementsAt(a: {
  /** The defender's cards before this one. */
  hand: Hand;
  seat: Seat;
  trumps: Suit | null;
  sofar: Array<{ seat: Seat; card: string }>;
  /** Who led each suit in the earlier tricks, in order. */
  leads: Array<{ seat: Seat; suit: Suit }>;
  /** The cards of the earlier tricks. */
  gone: Array<string>;
}): Carding {
  const { hand, seat } = a;
  const leader = a.sofar[0];
  if (!leader) {
    const agreements = SUITS.flatMap((suit): Array<Agreement> => {
      const held = hand[suit];
      const led = a.leads.filter((l) => l.suit === suit);
      if (!held) {
        return [];
      }
      if (led.length === 0) {
        const { rank, rule } = leadFrom(held, a.trumps !== null);
        return [{ suit, allowed: [suit + rank], rule }];
      }
      if (led[0].seat === partner(seat) && !led.some((l) => l.seat === seat)) {
        return [{ suit, allowed: [suit + returnFrom(held)], rule: "D1" }];
      }
      return [];
    });
    return { agreements, attitude: false };
  }
  const suit = leader.card[0];
  if (!isSuit(suit)) {
    return { agreements: [], attitude: false };
  }
  const held = hand[suit];
  if (!held) {
    return { agreements: [], attitude: true };
  }
  const ruffed = a.sofar.some((p) => p.card[0] === a.trumps && suit !== a.trumps);
  // The highest card of the suit led so far.
  const top = a.sofar
    .flatMap((p) => (p.card[0] === suit ? [p.card[1]] : []))
    .sort((x, y) => ORDER.indexOf(x) - ORDER.indexOf(y))[0];
  const beats = !ruffed && ORDER.indexOf(held[0]) < ORDER.indexOf(top);
  const all = held.split("").map((r) => suit + r);

  if (sameSide(leader.seat, seat)) {
    const gone = [...a.gone, ...a.sofar.map((p) => p.card)]
      .flatMap((c) => (c[0] === suit ? [c[1]] : []))
      .join("");
    const equals = topEquals(held, gone);
    const third = a.sofar.length === 2 && equals.length >= 2 && honor(held[0]) && beats;
    return {
      agreements: third
        ? [{ suit, allowed: all.filter((c) => !equals.slice(0, -1).includes(c[1])), rule: "D2" }]
        : [],
      attitude: true,
    };
  }
  const first = !a.gone.some((c) => c[0] === suit);
  const count =
    first &&
    suit !== a.trumps &&
    held.length >= 2 &&
    !honor(held[0]) &&
    (a.sofar.length === 1 || !beats);
  if (!count) {
    return { agreements: [], attitude: false };
  }
  return {
    agreements: [
      {
        suit,
        allowed: held.length % 2 === 0 ? all.slice(0, -1) : all.slice(-1),
        rule: "D3",
      },
    ],
    attitude: false,
  };
}
