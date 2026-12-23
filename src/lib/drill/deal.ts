// Deals for a drill: dealt at random, all four hands bid by the systems (review/system.ts), and
// dealt again until the auction and the user's hand are what the drill asks for. Pure.
import type { Seat } from "../bridge";
import { contractText, nextSeat, parseContract, partner, SEATS, SUITS } from "../bridge";
import type { Hand } from "../review/info";
import { fits } from "../review/info";
import { ORDER } from "../review/leads";
import type { End, Said } from "../review/sim";
import { endOf } from "../review/sim";
import { chooseCall, menuAt } from "../review/system";
import type { BidSpec, LeadSpec, Spec } from "./spec";
import { HERO, kindOf } from "./spec";

export interface Dealt {
  hands: Record<Seat, Hand>;
  dealer: Seat;
  vulnerable: string;
  /** The calls up to the user's turn, or the whole auction before a lead. */
  calls: Array<Said>;
}

const DECK = SUITS.flatMap((suit) => ORDER.split("").map((rank) => ({ suit, rank })));
const VULNERABLE = ["None", "NS", "EW", "All"];
const LONGEST = 40;

const none = (): Hand => ({ S: "", H: "", D: "", C: "" });

/** Deals fifty-two cards; ranks run high to low. */
function deal(rand: () => number): Record<Seat, Hand> {
  const owner = DECK.map((_, i) => i % 4);
  for (let i = owner.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [owner[i], owner[j]] = [owner[j], owner[i]];
  }
  const hands = { N: none(), E: none(), S: none(), W: none() };
  DECK.forEach((c, i) => {
    hands[SEATS[owner[i]]][c.suit] += c.rank;
  });
  return hands;
}

/** What the system has the seat to call say with its hand. */
const say = (said: Array<Said>, seat: Seat, hand: Hand) =>
  chooseCall(menuAt(said, seat, HERO), hand)?.call ?? "Pass";

const isOver = (said: Array<Said>) =>
  said.length > 3 && said.slice(-3).every((c) => c.text === "Pass");

/** Bids until `stop` or the end of the auction. */
export function bidOn(
  from: Array<Said>,
  dealer: Seat,
  hands: Record<Seat, Hand>,
  stop: (said: Array<Said>, seat: Seat) => boolean = () => false,
): Array<Said> {
  const said = [...from];
  let seat = nextSeat(dealer, said.length);
  while (!isOver(said) && said.length < LONGEST && !stop(said, seat)) {
    said.push({ seat, text: say(said, seat, hands[seat]) });
    seat = nextSeat(seat);
  }
  return said;
}

/** The auction up to the user's turn when it goes the way the drill has it. */
function upTo(s: BidSpec, hands: Record<Seat, Hand>, dealer: Seat): Array<Said> | null {
  const said: Array<Said> = [];
  let seat = dealer;
  // Passes to begin with, until the opener's turn or the user's.
  const first = s.opener ?? HERO;
  while (seat !== first) {
    if (say(said, seat, hands[seat]) !== "Pass") {
      return null;
    }
    said.push({ seat, text: "Pass" });
    seat = nextSeat(seat);
  }
  for (const turn of s.calls) {
    const text = say(said, seat, hands[seat]);
    if (!turn.includes(text)) {
      return null;
    }
    said.push({ seat, text });
    seat = nextSeat(seat);
  }
  return said;
}

/** The whole auction when it leaves the user on lead against a contract the drill asks for. */
function toLead(s: LeadSpec, hands: Record<Seat, Hand>, dealer: Seat): Array<Said> | null {
  const said = bidOn([], dealer, hands);
  const end = endOf(said);
  const kind = end && kindOf(contractText({ ...end.contract, doubled: "" }));
  if (!end || !kind || end.declarer !== nextSeat(HERO, 3) || !s.contracts.includes(kind)) {
    return null;
  }
  const bid = said.some((c) => c.seat === partner(HERO) && parseContract(c.text) !== null);
  return s.partner === "any" || bid === (s.partner === "bid") ? said : null;
}

/** The end of an auction, null when it was passed out or is still going on. */
export const finished = (said: Array<Said>): End | null => (isOver(said) ? endOf(said) : null);
export { isOver };

/** Null when `tries` deals held nothing of the kind. */
export function dealFor(s: Spec, rand: () => number, tries: number): Dealt | null {
  for (let i = 0; i < tries; i++) {
    const hands = deal(rand);
    if (!fits(hands[HERO], s.hand)) {
      continue;
    }
    const dealer = SEATS[Math.floor(rand() * 4)];
    const calls = s.kind === "bid" ? upTo(s, hands, dealer) : toLead(s, hands, dealer);
    if (calls) {
      const vulnerable = s.vulnerable === "any" ? VULNERABLE[Math.floor(rand() * 4)] : s.vulnerable;
      return { hands, dealer, vulnerable, calls };
    }
  }
  return null;
}
