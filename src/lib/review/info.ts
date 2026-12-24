// The information ledger of one board: what the user knows about the hands they cannot see, since
// when, and how sure it is. It is restated at every decision so that nothing known drops out of
// the reviewer's context, and it is what the odds are computed from. Pure; no DB imports.
import type { Contract, Seat, Suit } from "../bridge";
import {
  isSuit,
  nextSeat,
  parseAuction,
  parseContract,
  parseDeal,
  parsePlay,
  partner,
  sameSide,
  SEATS,
  SUIT_SYMBOL,
  SUITS,
  toSeatOrNull,
} from "../bridge";
import type { DdCard } from "./dd";
import type { Agreement } from "./leads";
import { agreementsAt, frenchLeadFrom, leadFrom, ORDER, returnFrom } from "./leads";

export type Hand = Record<Suit, string>;

/**
 * seen: cards on the table and arithmetic on them. agreed: the system card says so (a robot may
 * still deviate). inferred: follows from a lead agreement or from judgement.
 */
export type Certainty = "seen" | "agreed" | "inferred";

/** The chance that a claim of each kind holds, used when deals are drawn. */
export const CONFIDENCE: Record<Certainty, number> = { seen: 1, agreed: 0.9, inferred: 0.7 };

/** What a hand is known to look like, as dealt. Everything a program can check. */
export interface Shows {
  hcp?: [number, number];
  length?: Partial<Record<Suit, [number, number]>>;
  balanced?: true;
  /** Suit lengths against each other, e.g. ["C", ">", "D"]. */
  compare?: Array<[Suit, ">" | ">=" | "=", Suit]>;
  /** The hand is one of these types, e.g. clubs longer than diamonds, or three of each. */
  either?: Array<Shows>;
  /** The suit was dealt as one of these holdings (ranks high to low). */
  holding?: { suit: Suit; anyOf: Array<string> };
}

export interface Claim {
  id: string;
  /** The hand it describes. */
  seat: Seat;
  shows: Shows;
  certainty: Exclude<Certainty, "seen">;
  /** Known once this call of the auction or this card of the play has been seen. */
  phase: "auction" | "play";
  n: number;
  /** Why: the rule or the event behind it. */
  note: string;
}

/** A claim about one call: what the system says it shows (readCalls). */
export interface ReadCard {
  call: number;
  shows: Shows;
  certainty: Claim["certainty"];
  note: string;
}

/** The board columns the review reads (a `boards` row or a parsed PBN board). */
export interface ReviewBoard {
  boardNo: number;
  vulnerable: string;
  deal: string;
  declarer: string | null;
  contract: string | null;
  auction: string | null;
  play: string | null;
}

export interface FactCall {
  /** 1-based position in the auction. */
  n: number;
  seat: Seat;
  text: string;
  hero: boolean;
}

export interface FactCard extends DdCard {
  /** The user chose this card (their own, or declarer's and dummy's when their side declares). */
  hero: boolean;
  /** A real choice: the user chose it and more than one card was legal. Every one is reviewed. */
  decide: boolean;
}

/** The moment of one decision in the play, as the user saw it. */
export interface View {
  /** The card number of the decision. */
  n: number;
  seat: Seat;
  leader: Seat;
  /** This trick so far; empty when the user is on lead. */
  sofar: Array<{ seat: Seat; card: string }>;
  /** The cards left in the hands the user sees. */
  visible: Array<{ seat: Seat; hand: Hand }>;
  /** What each hidden hand has shown: cards played and suits it could not follow. */
  hidden: Array<{ seat: Seat; left: number; played: Array<string>; out: Array<Suit> }>;
  /** The cards the user has not seen yet: the hidden hands between them. */
  unseen: Array<string>;
  won: { declarer: number; defence: number };
  /** Ids of the claims known by now. */
  claims: Array<string>;
  /** The carding agreements on the user's card when defending (agreementsAt). */
  agreements: Array<Agreement>;
  /** A card that does not try to win is an attitude signal. */
  attitude: boolean;
}

export interface Info {
  boardNo: number;
  vulnerable: string;
  /** The deal as dealt. Only used to seed the drawing of deals, so that odds repeat. */
  key: string;
  dealer: Seat;
  hero: Seat;
  declarer: Seat;
  dummy: Seat;
  declaring: boolean;
  contract: Contract;
  /** The user's and dummy's hands as dealt. */
  mine: Hand;
  table: Hand;
  /** The HCP of the hidden hands between them: what the user can work out once dummy is down. */
  unseenHcp: number;
  calls: Array<FactCall>;
  cards: Array<FactCard>;
  claims: Array<Claim>;
  views: Array<View>;
  /** Who won each trick; null for a trick cut short by a claim. */
  winners: Array<Seat | null>;
}

// "JQKA" index + 1 is a card's HCP; other ranks give 0.
export function hcp(ranks: string) {
  let n = 0;
  for (const r of ranks) {
    n += "JQKA".indexOf(r) + 1;
  }
  return n;
}
export const handHcp = (h: Hand) => SUITS.reduce((n, u) => n + hcp(h[u]), 0);
export const showHand = (h: Hand) => SUITS.map((u) => `${u}:${h[u] || "-"}`).join(" ");

/** Whether a hand as dealt matches a claim. */
export function fits(h: Hand, s: Shows): boolean {
  if (s.hcp) {
    const points = handHcp(h);
    if (points < s.hcp[0] || points > s.hcp[1]) {
      return false;
    }
  }
  for (const u of SUITS) {
    const range = s.length?.[u];
    if (range && (h[u].length < range[0] || h[u].length > range[1])) {
      return false;
    }
  }
  if (s.balanced) {
    const lengths = SUITS.map((u) => h[u].length);
    if (Math.min(...lengths) < 2 || lengths.filter((n) => n === 2).length > 1) {
      return false;
    }
  }
  for (const [a, op, b] of s.compare ?? []) {
    const more = h[a].length - h[b].length;
    if (op === "=" ? more !== 0 : op === ">" ? more <= 0 : more < 0) {
      return false;
    }
  }
  if (s.either && !s.either.some((x) => fits(h, x))) {
    return false;
  }
  return !s.holding || s.holding.anyOf.includes(h[s.holding.suit]);
}

/**
 * What still holds of a claim that is not kept: a player who strays from the system is a few points
 * or a card off, not holding just anything.
 */
export function loosened(s: Shows): Shows {
  const length: NonNullable<Shows["length"]> = {};
  for (const u of SUITS) {
    const r = s.length?.[u];
    if (r) {
      length[u] = [r[0] - 1, r[1] + 1];
    }
  }
  return {
    hcp: s.hcp && [s.hcp[0] - 3, s.hcp[1] + 3],
    length,
    either: s.either?.map(loosened),
  };
}

const range = ([lo, hi]: [number, number], max: number, unit: string) =>
  lo === hi
    ? `${lo}${unit}`
    : hi >= max
      ? `${lo}${unit}以上`
      : lo === 0
        ? `${hi}${unit}以下`
        : `${lo}〜${hi}${unit}`;

/** A claim in words. `gone` drops holdings that cards seen since have ruled out. */
export function describe(s: Shows, gone: Array<string> = []): string {
  const parts: Array<string> = [];
  if (s.hcp) {
    parts.push(`HCP ${range(s.hcp, 37, "")}`);
  }
  if (s.balanced) {
    parts.push("バランス型");
  }
  for (const u of SUITS) {
    const r = s.length?.[u];
    if (r) {
      parts.push(`${SUIT_SYMBOL[u]}${range(r, 13, "枚")}`);
    }
  }
  for (const [a, op, b] of s.compare ?? []) {
    const [x, y] = [SUIT_SYMBOL[a], SUIT_SYMBOL[b]];
    parts.push(
      op === "="
        ? `${x}と${y}が同じ長さ`
        : op === ">"
          ? `${x}が${y}より長い`
          : `${x}が${y}と同じかより長い`,
    );
  }
  if (s.either) {
    parts.push(`次のいずれか: ${s.either.map((x) => `（${describe(x, gone)}）`).join("または")}`);
  }
  if (s.holding) {
    const { suit, anyOf } = s.holding;
    const left = anyOf.filter((h) => !h.split("").some((r) => gone.includes(suit + r)));
    parts.push(
      left.length === 0
        ? `${SUIT_SYMBOL[suit]}の持ち札: 矛盾しないものなし`
        : `${SUIT_SYMBOL[suit]}の持ち札は ${left.slice(0, 8).join(" / ")}${left.length > 8 ? ` ほか${left.length - 8}通り` : ""}`,
    );
  }
  return parts.join("、");
}

/** The calls of an auction with their seats; null when there is no auction. */
export function listCalls(
  auction: string | null,
): { dealer: Seat; calls: Array<Omit<FactCall, "hero">> } | null {
  const parsed = parseAuction(auction);
  return (
    parsed && {
      dealer: parsed.dealer,
      calls: parsed.calls.map((c, i) => ({
        n: i + 1,
        seat: nextSeat(parsed.dealer, i),
        text:
          c.kind === "bid"
            ? `${c.level}${c.strain}`
            : c.kind === "pass"
              ? "Pass"
              : c.kind.toUpperCase(),
      })),
    }
  );
}

// Every holding that contains `rank` plus any of `others`, for which the agreement picks `rank`.
function holdingsFor(rank: string, others: Array<string>, picks: (holding: string) => string) {
  const found: Array<string> = [];
  for (let mask = 0; mask < 1 << others.length; mask++) {
    const ranks = new Set([rank, ...others.filter((_, i) => mask & (1 << i))]);
    const holding = ORDER.split("")
      .filter((r) => ranks.has(r))
      .join("");
    if (picks(holding) === rank) {
      found.push(holding);
    }
  }
  return found;
}

/**
 * Null when the board has no hands, no contract or no auction: nothing to review.
 * `read` are the claims about the calls; claims from the play are added here.
 */
export function buildInfo(a: {
  board: ReviewBoard;
  hero: Seat;
  /** analysePlay's result; empty when the play was not recorded. */
  cards: Array<DdCard>;
  read: Array<ReadCard>;
}): Info | null {
  const b = a.board;
  const hands = parseDeal(b.deal);
  const contract = parseContract(b.contract);
  const declarer = toSeatOrNull(b.declarer);
  const auction = listCalls(b.auction);
  if (!hands || !contract || !declarer || !auction) {
    return null;
  }
  const declaring = sameSide(declarer, a.hero);
  const dummy = partner(declarer);
  // On Funbridge the user plays both hands when their side declares.
  const heroSeats: Array<Seat> = declaring ? [declarer, dummy] : [a.hero];
  const concealed = SEATS.filter((s) => s !== dummy && !heroSeats.includes(s));
  const suitContract = contract.strain !== "NT";

  const calls = auction.calls.map((c) => ({ ...c, hero: c.seat === a.hero }));
  const cards = a.cards.map((c) => {
    const hero = heroSeats.includes(c.seat);
    return { ...c, hero, decide: hero && c.legal.length > 1 };
  });
  const claims: Array<Claim> = a.read.map((r, i) => ({
    id: `I${i + 1}`,
    seat: calls[r.call - 1].seat,
    shows: r.shows,
    certainty: r.certainty,
    phase: "auction",
    n: r.call,
    note: `コール${r.call} ${calls[r.call - 1].text}: ${r.note}`,
  }));

  const mine = { ...hands[a.hero] };
  const unseenHcp = concealed.reduce((n, s) => n + handHcp(hands[s]), 0);
  const table = { ...hands[dummy] };
  const tricks = parsePlay(b.play, contract.strain);
  const views: Array<View> = [];
  const played: Record<Seat, Array<string>> = { N: [], E: [], S: [], W: [] };
  const out: Record<Seat, Array<Suit>> = { N: [], E: [], S: [], W: [] };
  const leads: Array<{ seat: Seat; suit: Suit }> = [];
  const won = { declarer: 0, defence: 0 };
  tricks.forEach((t, ti) => {
    const row = cards.filter((c) => c.trick === ti + 1);
    row.forEach((c, k) => {
      const suit = c.card[0];
      const rank = c.card[1];
      if (!isSuit(suit)) {
        return;
      }
      const hand = hands[c.seat];
      if (c.decide) {
        // Dummy comes down after the opening lead.
        const visible = c.n === 1 ? heroSeats : SEATS.filter((s) => !concealed.includes(s));
        const hiddenSeats = SEATS.filter((s) => !visible.includes(s));
        views.push({
          n: c.n,
          seat: c.seat,
          leader: row[0].seat,
          sofar: row.slice(0, k).map((p) => ({ seat: p.seat, card: p.card })),
          visible: visible.map((s) => ({ seat: s, hand: { ...hands[s] } })),
          hidden: hiddenSeats.map((s) => ({
            seat: s,
            left: SUITS.reduce((n, u) => n + hands[s][u].length, 0),
            played: [...played[s]],
            out: [...out[s]],
          })),
          unseen: hiddenSeats.flatMap((s) =>
            SUITS.flatMap((u) => hands[s][u].split("").map((r) => u + r)),
          ),
          won: { ...won },
          claims: claims.map((x) => x.id),
          ...(declaring
            ? { agreements: [], attitude: false }
            : agreementsAt({
                hand,
                seat: c.seat,
                trumps: contract.strain === "NT" ? null : contract.strain,
                sofar: row.slice(0, k).map((p) => ({ seat: p.seat, card: p.card })),
                leads,
                gone: cards.filter((x) => x.trick < c.trick).map((x) => x.card),
              })),
        });
      }
      if (k === 0 && concealed.includes(c.seat)) {
        // A hidden hand's lead says what it holds in the suit. The cards it could hold with the
        // one led are those the user cannot see.
        const others = concealed.flatMap((s) => hands[s][suit].split("")).filter((r) => r !== rank);
        const before = new Set(played[c.seat].filter((x) => x[0] === suit).map((x) => x[1]));
        const returning =
          leads.some((l) => l.suit === suit && l.seat === partner(c.seat)) &&
          !leads.some((l) => l.suit === suit && l.seat === c.seat);
        const anyOf =
          c.n === 1
            ? holdingsFor(rank, others, (h) =>
                // Funbridge's robots in East-West lead by the French rules, partner by the user's.
                sameSide(c.seat, a.hero)
                  ? leadFrom(h, suitContract).rank
                  : frenchLeadFrom(h, suitContract),
              )
            : returning
              ? holdingsFor(rank, others, returnFrom).map((left) =>
                  ORDER.split("")
                    .filter((r) => left.includes(r) || before.has(r))
                    .join(""),
                )
              : [];
        if (anyOf.length > 0) {
          claims.push({
            id: `I${claims.length + 1}`,
            seat: c.seat,
            shows: { holding: { suit, anyOf } },
            certainty: "inferred",
            phase: "play",
            n: c.n,
            note: `カード${c.n} ${c.card}: ${c.n === 1 ? (sameSide(c.seat, a.hero) ? "オープニングリードは自分たちのリードの約束どおり" : "オープニングリードは相手のリードの約束（NTは4th best、スーツはpair-impair）どおり") : "パートナーのスーツの返しは、残り2枚なら上、3枚以上なら元の4th best"}`,
          });
        }
      }
      if (k === 0) {
        leads.push({ seat: c.seat, suit });
      }
      hand[suit] = hand[suit].replace(rank, "");
      played[c.seat].push(c.card);
      const led = row[0].card[0];
      if (isSuit(led) && suit !== led && !out[c.seat].includes(led)) {
        out[c.seat].push(led);
      }
    });
    if (t.winner) {
      won[sameSide(t.winner, declarer) ? "declarer" : "defence"]++;
    }
  });

  return {
    boardNo: b.boardNo,
    vulnerable: b.vulnerable,
    key: b.deal,
    dealer: auction.dealer,
    hero: a.hero,
    declarer,
    dummy,
    declaring,
    contract,
    mine,
    table,
    unseenHcp,
    calls,
    cards,
    claims,
    views,
    winners: tricks.map((t) => t.winner),
  };
}
