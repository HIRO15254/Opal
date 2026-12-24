// Bridge helpers shared by pages and the server. No DB imports here.

export type Seat = "N" | "E" | "S" | "W";
export type Suit = "S" | "H" | "D" | "C";
export type Strain = Suit | "NT";

export const SEATS: Array<Seat> = ["N", "E", "S", "W"];
export const SUITS: Array<Suit> = ["S", "H", "D", "C"];
export const STRAINS: Array<Strain> = ["NT", "S", "H", "D", "C"];
/**
 * Suit symbols for plain text. U+FE0E asks for the text glyph; without it Windows draws ♦ and ♥
 * as emoji. Where a component can be used, SuitIcon draws them in colour.
 */
export const SUIT_SYMBOL: Record<Suit, string> = {
  S: "♠\uFE0E",
  H: "♥\uFE0E",
  D: "♦\uFE0E",
  C: "♣\uFE0E",
};

export const isSeat = (v: string | null | undefined): v is Seat =>
  v === "N" || v === "E" || v === "S" || v === "W";
export const isSuit = (v: string | null | undefined): v is Suit =>
  v === "S" || v === "H" || v === "D" || v === "C";
/** A seat from stored text; anything else becomes `fallback`. */
export const toSeat = (v: string | null | undefined, fallback: Seat): Seat =>
  isSeat(v) ? v : fallback;
export const toSeatOrNull = (v: string | null | undefined): Seat | null => (isSeat(v) ? v : null);

export const nextSeat = (s: Seat, n = 1): Seat => SEATS[(SEATS.indexOf(s) + n) % 4];
export const partner = (s: Seat): Seat => nextSeat(s, 2);
export const sameSide = (a: Seat, b: Seat) => a === b || partner(a) === b;

/** Hands keyed by seat, each suit as a rank string ("AKT93"). */
export type Hands = Record<Seat, Record<Suit, string>>;

/** PBN Deal "N:AK.QJ.T9.876 ..." → hands. */
export function parseDeal(deal: string): Hands | null {
  const m = /^([NESW]):(.+)$/.exec(deal.trim());
  if (!m) {
    return null;
  }
  const parts = m[2].trim().split(/\s+/);
  if (parts.length !== 4) {
    return null;
  }
  const first = m[1];
  if (!isSeat(first)) {
    return null;
  }
  const hand = (k: number): Record<Suit, string> => {
    const [sp = "", he = "", di = "", cl = ""] = (parts[(k + 4) % 4] ?? "").split(".");
    return { S: sp, H: he, D: di, C: cl };
  };
  const at = (seat: Seat) => hand(SEATS.indexOf(seat) - SEATS.indexOf(first));
  return { N: at("N"), E: at("E"), S: at("S"), W: at("W") };
}

export interface Contract {
  level: number;
  strain: Strain;
  doubled: "" | "X" | "XX";
}

/** "4HX" → {4, H, X}. Returns null for "Pass" and unknown values. */
export function parseContract(c: string | null | undefined): Contract | null {
  const m = /^([1-7])(NT|N|S|H|D|C)(XX|X)?$/i.exec((c ?? "").trim());
  if (!m) {
    return null;
  }
  const st = m[2].toUpperCase();
  const strain: Strain | null = st === "N" || st === "NT" ? "NT" : isSuit(st) ? st : null;
  if (!strain) {
    return null;
  }
  const dbl = m[3]?.toUpperCase();
  return { level: Number(m[1]), strain, doubled: dbl === "X" || dbl === "XX" ? dbl : "" };
}

/** {4, H, X} → "4HX". */
export const contractText = (c: Contract) => `${c.level}${c.strain}${c.doubled}`;

/** Tricks over (+) or under (−) the contract, as "=", "+1", "−2". */
export function resultText(c: Contract | null, tricks: number | null): string {
  if (!c || tricks === null) {
    return "";
  }
  const d = tricks - (c.level + 6);
  return d === 0 ? "=" : d > 0 ? `+${d}` : `−${-d}`;
}

/** Where a bid stands among all of them: 1C lowest, 7NT highest. */
export const bidRank = (c: Contract) => c.level * STRAINS.length - STRAINS.indexOf(c.strain);

/**
 * Whether `seat` may make a call ("1NT", "X", "XX", "Pass") after `before`: a bid is higher than
 * the last one, only the opponents' bid is doubled, and only their double redoubled.
 */
export function isLegalCall(
  before: Array<{ seat: Seat; text: string }>,
  seat: Seat,
  text: string,
): boolean {
  if (text === "Pass") {
    return true;
  }
  const last = before.filter((c) => c.text !== "Pass").at(-1);
  if (text === "X" || text === "XX") {
    return (
      last !== undefined &&
      !sameSide(last.seat, seat) &&
      (text === "XX" ? last.text === "X" : parseContract(last.text) !== null)
    );
  }
  const bid = parseContract(text);
  const standing = before.flatMap((c) => parseContract(c.text) ?? []).at(-1);
  return bid !== null && (!standing || bidRank(bid) > bidRank(standing));
}

export interface Said {
  seat: Seat;
  text: string;
}

/** Where an auction ended; null when everybody passed. */
export interface End {
  contract: Contract;
  declarer: Seat;
}

/** The contract the calls so far come to; null before the first bid. */
export function endOf(calls: Array<Said>): End | null {
  const last = calls.filter((c) => parseContract(c.text)).at(-1);
  const bid = parseContract(last?.text);
  if (!bid || !last) {
    return null;
  }
  const doubled = calls
    .slice(calls.indexOf(last) + 1)
    .filter((c) => c.text !== "Pass")
    .at(-1)?.text;
  const declarer = calls.find(
    (c) => sameSide(c.seat, last.seat) && parseContract(c.text)?.strain === bid.strain,
  );
  return {
    contract: { ...bid, doubled: doubled === "X" || doubled === "XX" ? doubled : "" },
    declarer: declarer?.seat ?? last.seat,
  };
}

export type Call =
  | { kind: "bid"; level: number; strain: Strain }
  | { kind: "pass" }
  | { kind: "x" }
  | { kind: "xx" };

/** PBN Auction section "E\n1C Pass 1H Pass\n…" → dealer and calls. Notes like =1= and $n are dropped. */
export function parseAuction(text: string | null): { dealer: Seat; calls: Array<Call> } | null {
  if (!text) {
    return null;
  }
  const [first, ...rest] = text.split(/\s+/).filter(Boolean);
  const dealer = first;
  if (!isSeat(dealer)) {
    return null;
  }
  const calls: Array<Call> = [];
  for (const tok of rest) {
    if (/^(=\d+=|\$\d+|\*|AP|\+|-)$/i.test(tok)) {
      if (/^AP$/i.test(tok)) {
        calls.push({ kind: "pass" }, { kind: "pass" }, { kind: "pass" });
      }
      continue;
    }
    const t = tok.replace(/[!?]+$/, "");
    if (/^pass$/i.test(t)) {
      calls.push({ kind: "pass" });
    } else if (/^x$/i.test(t)) {
      calls.push({ kind: "x" });
    } else if (/^xx$/i.test(t)) {
      calls.push({ kind: "xx" });
    } else {
      const b = parseContract(t);
      if (b) {
        calls.push({ kind: "bid", level: b.level, strain: b.strain });
      }
    }
  }
  return { dealer, calls };
}

export interface Card {
  suit: Suit;
  rank: string;
}
export interface Trick {
  leader: Seat;
  cards: Partial<Record<Seat, Card>>;
  winner: Seat | null;
}

const RANKS = "23456789TJQKA";
export const parseCard = (t: string): Card | null => {
  const m = /^([SHDC])([2-9TJQKA])$/i.exec(t.trim());
  const suit = m?.[1].toUpperCase();
  return m && isSuit(suit) ? { suit, rank: m[2].toUpperCase() } : null;
};

/**
 * PBN Play section: first token is the opening leader, then rows of four cards in seat order
 * starting from that leader (N E S W rotated). Each row is one trick in column order, so the
 * leader of a later trick is found from the winner of the previous trick.
 */
export function parsePlay(text: string | null, trump: Strain | null): Array<Trick> {
  if (!text) {
    return [];
  }
  const lines = text
    .split("\n")
    .map((l) => l.trim())
    .filter(Boolean);
  const first = lines.shift()?.split(/\s+/)[0];
  if (!isSeat(first)) {
    return [];
  }
  const cols: Array<Seat> = [first, nextSeat(first), nextSeat(first, 2), nextSeat(first, 3)];
  const tricks: Array<Trick> = [];
  let leader: Seat = first;
  for (const line of lines) {
    const toks = line.split(/\s+/);
    const cards: Partial<Record<Seat, Card>> = {};
    toks.forEach((tok, i) => {
      const c = parseCard(tok);
      if (c && cols[i]) {
        cards[cols[i]] = c;
      }
    });
    if (Object.keys(cards).length === 0) {
      continue;
    }
    const winner = trickWinner(leader, cards, trump);
    tricks.push({ leader, cards, winner });
    if (!winner) {
      break;
    }
    leader = winner;
  }
  return tricks;
}

export function trickWinner(
  leader: Seat,
  cards: Partial<Record<Seat, Card>>,
  trump: Strain | null,
): Seat | null {
  const led = cards[leader];
  if (!led || Object.keys(cards).length < 4) {
    return null;
  }
  let best: Seat = leader;
  for (const s of SEATS) {
    const c = cards[s];
    const b = cards[best];
    if (!c || !b) {
      return null;
    }
    const beats =
      (c.suit === b.suit && RANKS.indexOf(c.rank) > RANKS.indexOf(b.rank)) ||
      (trump !== null && trump !== "NT" && c.suit === trump && b.suit !== trump);
    if (beats) {
      best = s;
    }
  }
  return best;
}

/** One row of the field distribution: "rank,contract,decl,tricks,score,result,count". */
export interface FieldRow {
  rank: number;
  contract: string;
  declarer: Seat | null;
  tricks: number | null;
  score: number;
  result: number;
  count: number;
}

export function parseContractGroups(v: string | null): Array<FieldRow> {
  if (!v) {
    return [];
  }
  return v
    .split(";")
    .filter(Boolean)
    .map((r) => {
      const [rank, contract, decl, tricks, score, result, count] = r.split(",");
      return {
        rank: Number(rank),
        contract: contract ?? "",
        declarer: toSeatOrNull(decl),
        tricks: tricks === undefined || tricks === "" ? null : Number(tricks),
        score: Number(score),
        result: Number(result),
        count: Number(count),
      };
    });
}

/** Merge rows that differ only by source row (same contract, declarer, tricks, score). */
export function mergeField(rows: Array<FieldRow>): Array<FieldRow> {
  const map = new Map<string, FieldRow>();
  for (const r of rows) {
    const k = `${r.contract}|${r.declarer}|${r.tricks}|${r.score}`;
    const m = map.get(k);
    if (m) {
      m.count += r.count;
    } else {
      map.set(k, { ...r });
    }
  }
  return [...map.values()].sort(
    (a, b) => b.score - a.score || a.contract.localeCompare(b.contract),
  );
}

/** A final contract of the field: how many played it and what share of the field that is. */
export interface FieldContract {
  contract: string;
  declarer: Seat | null;
  count: number;
  share: number;
}

const players = (rows: Array<FieldRow>) => rows.reduce((n, r) => n + r.count, 0);

/** The field's final contracts whatever the tricks taken, most played first. */
export function fieldContracts(rows: Array<FieldRow>): Array<FieldContract> {
  const total = players(rows);
  const map = new Map<string, FieldContract>();
  for (const r of rows) {
    const key = `${r.contract}|${r.declarer}`;
    const found = map.get(key) ?? {
      contract: r.contract,
      declarer: r.declarer,
      count: 0,
      share: 0,
    };
    found.count += r.count;
    found.share = found.count / total;
    map.set(key, found);
  }
  return [...map.values()].sort((a, b) => b.count - a.count);
}

/** Among the players in one contract: how many, and how many of them took more or fewer tricks. */
export interface FieldTricks {
  players: number;
  more: number;
  fewer: number;
}

/** How declarer's tricks compare with `tricks` among the field's declarers in the same contract. */
export function fieldTricks(
  rows: Array<FieldRow>,
  contract: string,
  declarer: Seat,
  tricks: number,
): FieldTricks {
  const same = rows.filter(
    (r) => r.contract === contract && r.declarer === declarer && r.tricks !== null,
  );
  return {
    players: players(same),
    more: players(same.filter((r) => (r.tricks ?? 0) > tricks)),
    fewer: players(same.filter((r) => (r.tricks ?? 0) < tricks)),
  };
}

export const ordinal = (n: number) => {
  const v = n % 100;
  const d = n % 10;
  const s = v >= 11 && v <= 13 ? "th" : d === 1 ? "st" : d === 2 ? "nd" : d === 3 ? "rd" : "th";
  return `${n.toLocaleString("en-US")}${s}`;
};
