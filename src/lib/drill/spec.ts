// What a drill deals: the point of the auction or the contract to lead against, what the user holds
// and how it is scored. The user is always South. Pure; shared by the pages and the server.
import type { Seat, Suit } from "../bridge";
import { nextSeat, parseContract } from "../bridge";
import type { Shows } from "../review/info";
import { describe } from "../review/info";
import type { Scored } from "../score";

export const HERO: Seat = "S";

/** What the user's hand is to be like; anything left out may be as it comes. */
export type HandSpec = Pick<Shows, "hcp" | "length" | "balanced">;

export const VULNERABLE = ["any", "None", "NS", "EW", "All"] as const;
export type Vulnerable = (typeof VULNERABLE)[number];
export const VULNERABLE_LABEL: Record<Vulnerable, string> = {
  any: "おまかせ",
  None: "両チームともノンバル",
  NS: "味方だけバル",
  EW: "相手だけバル",
  All: "両チームともバル",
};

/** The contracts to lead against, by kind. */
export const CONTRACTS = ["nt", "3nt", "part", "major", "minor"] as const;
export type ContractKind = (typeof CONTRACTS)[number];
export const CONTRACT_LABEL: Record<ContractKind, string> = {
  nt: "1NT・2NT",
  "3nt": "3NT",
  part: "スーツのパートスコア",
  major: "4♥・4♠",
  minor: "5♣・5♦",
};

export const PARTNER = ["any", "bid", "silent"] as const;
export type PartnerSaid = (typeof PARTNER)[number];

interface Common {
  hand: HandSpec;
  unit: Scored;
  vulnerable: Vulnerable;
}

/** The user is to call. Everybody before the opener has passed. */
export interface BidSpec extends Common {
  kind: "bid";
  /** Null: nobody has opened yet. */
  opener: Seat | null;
  /** The calls from the opening on, up to the user's turn; any one of each. */
  calls: Array<Array<string>>;
}

/** The user is to lead: East declares. */
export interface LeadSpec extends Common {
  kind: "lead";
  contracts: Array<ContractKind>;
  partner: PartnerSaid;
}

export type Spec = BidSpec | LeadSpec;

/** Whether the calls lead up to the user's turn. */
export const isWhole = (s: Spec) =>
  s.kind === "lead"
    ? s.contracts.length > 0
    : s.opener === null
      ? s.calls.length === 0
      : s.calls.every((c) => c.length > 0) &&
        s.calls[0]?.every((c) => parseContract(c) !== null) === true &&
        nextSeat(s.opener, s.calls.length) === HERO;

export function kindOf(contract: string): ContractKind | null {
  const c = parseContract(contract);
  if (!c || c.level > 5) {
    return null;
  }
  if (c.strain === "NT") {
    return c.level < 3 ? "nt" : c.level === 3 ? "3nt" : null;
  }
  const major = c.strain === "S" || c.strain === "H";
  if (major ? c.level < 4 : c.level < 5) {
    return "part";
  }
  return major ? (c.level === 4 ? "major" : null) : "minor";
}

const ANY = { hand: {}, unit: "imp", vulnerable: "any" } as const;
const ONE = ["1C", "1D", "1H", "1S"];

/** Drills to start from. */
export const PRESETS: Array<{ name: string; spec: Spec }> = [
  {
    name: "1NTへの応答",
    spec: { ...ANY, kind: "bid", opener: "N", calls: [["1NT"], ["Pass"]] },
  },
  {
    name: "メジャーのオープンへの応答",
    spec: { ...ANY, kind: "bid", opener: "N", calls: [["1H", "1S"], ["Pass"]] },
  },
  {
    name: "マイナーのオープンへの応答",
    spec: { ...ANY, kind: "bid", opener: "N", calls: [["1C", "1D"], ["Pass"]] },
  },
  {
    name: "割り込まれたあとの応答",
    spec: {
      ...ANY,
      kind: "bid",
      opener: "N",
      calls: [ONE, ["1D", "1H", "1S", "2C", "2D", "2H"]],
    },
  },
  {
    name: "オープンしたあとのリビッド",
    spec: {
      ...ANY,
      kind: "bid",
      opener: "S",
      calls: [ONE, ["Pass"], ["1D", "1H", "1S", "1NT", "2C", "2D", "2H"], ["Pass"]],
    },
  },
  {
    name: "オーバーコールとダブル",
    spec: { ...ANY, kind: "bid", opener: "E", calls: [ONE] },
  },
  { name: "オープンするかどうか", spec: { ...ANY, kind: "bid", opener: null, calls: [] } },
  {
    name: "3NTへのリード",
    spec: { ...ANY, kind: "lead", contracts: ["3nt"], partner: "any" },
  },
  {
    name: "4♥・4♠へのリード",
    spec: { ...ANY, kind: "lead", contracts: ["major"], partner: "any" },
  },
  {
    name: "パートスコアへのリード",
    spec: { ...ANY, kind: "lead", contracts: ["nt", "part"], partner: "any" },
  },
];

const SUIT_ORDER: Array<Suit> = ["S", "H", "D", "C"];

/** The same text for the same drill, however it was put together. */
export function canonical(s: Spec): string {
  const { hcp, length = {}, balanced } = s.hand;
  const hand = [hcp ?? null, SUIT_ORDER.map((u) => length[u] ?? null), balanced ?? false];
  return JSON.stringify(
    s.kind === "bid"
      ? ["bid", s.opener, s.calls.map((c) => [...c].sort()), hand, s.unit, s.vulnerable]
      : ["lead", [...s.contracts].sort(), s.partner, hand, s.unit, s.vulnerable],
  );
}

/** The situation alone, whatever is asked of the hand and however it is scored. */
export const situationOf = (s: Spec) =>
  canonical({ ...s, hand: {}, unit: "imp", vulnerable: "any" });

const callText = (c: string) => (c === "Pass" ? "パス" : c);

/** What a drill is about in a few words. */
export function nameOf(s: Spec): string {
  const preset = PRESETS.find((p) => situationOf(p.spec) === situationOf(s));
  const what =
    preset?.name ??
    (s.kind === "lead"
      ? `${s.contracts.map((c) => CONTRACT_LABEL[c]).join("・")}へのリード${s.partner === "bid" ? "（パートナーがビッド）" : s.partner === "silent" ? "（パートナーはパス）" : ""}`
      : s.calls.map((c) => c.map(callText).join("/")).join(" – "));
  const hand = describe(s.hand);
  return hand ? `${what}・${hand}` : what;
}
