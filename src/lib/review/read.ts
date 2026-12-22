// The agent's reading of an auction: what each call shows under the system card of the caller's
// side, as claims a program can check. It sees the calls only, never a hand, so one reading serves
// every board with the same auction, seat and systems. Pure; used by the server.
import { z } from "zod";
import type { Seat } from "../bridge";
import { sameSide } from "../bridge";
import type { SystemBlock } from "../claude";
import type { Alternative, FactCall, ReadCard } from "./info";
import { readAnswer } from "./prompt";

const SHARED = `You read a bridge auction for a reviewer. For each call of each of the four players, say what it shows about the caller's hand under the system card of the caller's side, as claims a program can check: the SYSTEM CARD for the user and partner, the OPPONENTS' SYSTEM CARD for the two opponents. Separately, you name the final contracts the auction could have ended in had the user called differently. You see the calls only.

OUTPUT
One JSON object and nothing else (no code fence):
{"cards": [{"call": <call number>, "shows": {...}, "certainty": "agreed" | "inferred", "note": string}], "alternatives": [{"call": <call number>, "bid": string, "contract": string, "declarer": "N" | "E" | "S" | "W"}]}
"shows" describes the hand as dealt (13 cards) with any of these keys; leave out a key that does not apply:
- "hcp": [min, max], high-card points, 0 to 37
- "length": {"S": [min, max], "H": [min, max], "D": [min, max], "C": [min, max]}, only the suits the call says something about
- "balanced": true, for 4-3-3-3, 4-4-3-2 or 5-3-3-2
- "compare": [["C", ">", "D"]], suit lengths against each other with ">", ">=" or "="
- "either": [{...}, {...}], when the call covers different hand types: the hand matches at least one of them, each written with the keys above (e.g. a 1C opening: clubs longer than diamonds, or exactly three of each)

RULES
- A card holds only what its call adds, given the calls before it. A later call by the same player gets its own card; do not repeat what an earlier card says.
- agreed: the caller's system card states it for this auction. inferred: it follows by judgement, for example what the player would have bid with another hand, or the system card is silent and you fall back on standard practice.
- Write down what a call denies. Go through this list for every call: each suit the player could have bid at that level or lower and did not; a raise of partner's suit that was available; a rebid of the player's own suit; a notrump bid; a stronger and a weaker action. Each one the system card would have required with some hand excludes that hand.
- Put the agreed part and the inferred part of one call in two cards.
- Ranges are in HCP. Where the system card counts points with distribution, lower the minimum by one.
- A pass is a call: write what it denies, like any other. A pass before anyone has opened denies an opening bid and a preempt: an HCP maximum below the opening minimum, and no suit long enough to preempt. A pass over an opponent's opening or overcall denies each action the system card would have required: an overcall, a takeout double, a 1NT overcall. A pass of partner's forcing or invitational bid denies the values to go on. Most of these are "inferred".
- Every card shows something: never write a card whose "shows" is empty. Every bid, double and redouble gets a card, the opponents' and partner's as much as the user's: when the system card is silent, infer from standard practice. Leave out only a pass that shows nothing checkable, such as a pass forced by the auction.
- note: the rule in a few words, in Japanese, ending in a noun, e.g. "ミニマムのバランス型、見せる4枚メジャーなし". It is shown beside the call, so do not name the call again. Bids as 1NT, 2H, Pass, X; a suit always as ♠ ♥ ♦ ♣ (♥4枚), never by its name.

ALTERNATIVES
The reviewer sets the contract the auction reached against the contracts another call of the user would have led to, by simulation. Take the user's last call that decided where the auction ended (its level, its strain, or declaring instead of defending) and name up to three other calls the user could have made there, or none ([]).
- "call": that call's number, the same for every alternative. "bid": the other call: "Pass", "X", "XX" or a bid such as "3NT". "contract": the final contract that would most plausibly follow, e.g. "4S"; write X or XX only when the other call is itself the double or redouble, e.g. "4HX". "declarer": who would declare it, the first of that side to name the strain.
- Name another call when some hand consistent with the user's earlier calls would make it: passing instead of bidding on, bidding game or slam instead of stopping or inviting, stopping instead of bidding game, the other strain the side had shown, competing one level higher, doubling or passing out the opponents' contract.
- The simulation compares final contracts only, so the contract need not be certain. Name none only when the user had no such decision: every call forced, or passes with nothing to bid.
- Do not name the contract the auction reached.`;

export function buildReadSystem(a: {
  /** The user's side's agreements. */
  card: string;
  /** The opponents' agreements. */
  opponents: string;
  rules: string;
}): Array<SystemBlock> {
  return [
    { type: "text", text: SHARED, cache_control: { type: "ephemeral" } },
    {
      type: "text",
      text: `SYSTEM CARD (the user and partner)\n${a.card}\n\nOPPONENTS' SYSTEM CARD\n${a.opponents}\n\nRULES OF PLAY\n${a.rules}`,
    },
  ];
}

export function buildReadPrompt(a: {
  dealer: string;
  vulnerable: string;
  /** The user's seat. */
  hero: Seat;
  calls: Array<Pick<FactCall, "n" | "seat" | "text">>;
}): string {
  const side = sameSide(a.hero, "N") ? ["N-S", "E-W"] : ["E-W", "N-S"];
  return `The user sits ${a.hero}: ${side[0]} play the SYSTEM CARD, ${side[1]} the OPPONENTS' SYSTEM CARD.\nDealer ${a.dealer}, vulnerable ${a.vulnerable}.\n${a.calls.map((c) => `${c.n} ${c.seat} ${c.text}`).join("\n")}`;
}

const Range = z.tuple([z.number().int().min(0), z.number().int().min(0)]);
const SuitName = z.enum(["S", "H", "D", "C"]);
const Type = z.object({
  hcp: Range.optional(),
  length: z
    .object({
      S: Range.optional(),
      H: Range.optional(),
      D: Range.optional(),
      C: Range.optional(),
    })
    .optional(),
  balanced: z.literal(true).optional(),
  compare: z.array(z.tuple([SuitName, z.enum([">", ">=", "="]), SuitName])).optional(),
});
const Output = z.object({
  cards: z.array(
    z.object({
      call: z.number().int(),
      shows: Type.extend({ either: z.array(Type).min(2).optional() }),
      certainty: z.enum(["agreed", "inferred"]),
      note: z.string().min(1),
    }),
  ),
  alternatives: z
    .array(
      z.object({
        call: z.number().int(),
        bid: z.string().regex(/^(Pass|X|XX|[1-7](NT|[SHDC]))$/),
        contract: z.string().regex(/^[1-7](NT|[SHDC])(XX|X)?$/),
        declarer: z.enum(["N", "E", "S", "W"]),
      }),
    )
    .max(3),
});

const isBid = (text: string) => /^[1-7]/.test(text);
const undoubled = (contract: string) => contract.replace(/X+$/, "");

/**
 * An alternative with what the auction itself settles put right: a pass that ends the auction
 * leaves the contract standing as it is, a contract is doubled only by the alternative itself,
 * and a strain is declared by the first of the side to name it.
 */
function settle(
  x: Alternative,
  calls: Array<Pick<FactCall, "seat" | "text">>,
  hero: Seat,
): Alternative {
  const before = calls.slice(0, x.call - 1);
  const last = before.map((c) => isBid(c.text)).lastIndexOf(true);
  const standing = last < 0 ? null : before[last];
  const doubled =
    before
      .slice(last + 1)
      .filter((c) => c.text !== "Pass")
      .at(-1)?.text ?? "";
  const ends =
    x.bid === "Pass" &&
    before.length - last > 2 &&
    before.slice(-2).every((c) => c.text === "Pass");
  const doubles = x.bid === "X" || x.bid === "XX";
  const contract =
    standing && ends
      ? standing.text + doubled
      : !doubles
        ? undoubled(x.contract)
        : standing && undoubled(x.contract) === standing.text
          ? standing.text + x.bid
          : x.contract;
  const side = standing && ends ? standing.seat : x.declarer;
  // Who names the strain first: in the calls so far, with the other call, or as the auction went on.
  const named = [
    ...before,
    ...(isBid(x.bid) ? [{ seat: hero, text: x.bid }] : []),
    ...calls.slice(x.call),
  ].find(
    (c) =>
      isBid(c.text) && c.text.slice(1) === undoubled(contract).slice(1) && sameSide(c.seat, side),
  );
  return { ...x, contract, declarer: named?.seat ?? x.declarer };
}

/**
 * Checks the agent's answer: each card belongs to a call of this auction and its ranges make
 * sense, every bid and double has a card, and each alternative is to a call of the user (`hero`)
 * and names another call. The alternatives returned are those to the last such call, settled.
 */
export function parseRead(
  text: string,
  calls: Array<Pick<FactCall, "n" | "seat" | "text">>,
  hero: Seat,
):
  | { ok: true; cards: Array<ReadCard>; alternatives: Array<Alternative> }
  | { ok: false; issues: Array<string> } {
  const parsed = readAnswer(text, Output);
  if (!parsed.ok) {
    return parsed;
  }
  const { alternatives } = parsed.data;
  const strays = alternatives.flatMap((x) => {
    const call = calls[x.call - 1];
    return call?.seat !== hero
      ? [`alternatives: call ${x.call} is not one of the user's calls`]
      : call.text === x.bid
        ? [`alternatives: call ${x.call}: ${x.bid} is the call the user made`]
        : [];
  });
  const faults = parsed.data.cards.flatMap((c) => {
    if (c.call < 1 || c.call > calls.length) {
      return [`cards: there is no call ${c.call}`];
    }
    const ranges = [c.shows, ...(c.shows.either ?? [])].flatMap((s) => [
      s.hcp,
      ...Object.values(s.length ?? {}),
    ]);
    return ranges.some((r) => r && r[0] > r[1])
      ? [`cards: call ${c.call}: a range has its minimum above its maximum`]
      : [];
  });
  const carded = new Set(parsed.data.cards.map((c) => c.call));
  const bare = calls.filter((c) => c.text !== "Pass" && !carded.has(c.n));
  const issues = [
    ...faults,
    ...(bare.length > 0
      ? [
          `cards: no card for ${bare.map((c) => `call ${c.n} (${c.seat} ${c.text})`).join(", ")}: every bid, double and redouble of every player gets a card`,
        ]
      : []),
    ...strays,
  ];
  if (issues.length > 0) {
    return { ok: false, issues };
  }
  const at = Math.max(...alternatives.map((x) => x.call));
  return {
    ok: true,
    cards: parsed.data.cards,
    alternatives: alternatives.flatMap((x) => (x.call === at ? [settle(x, calls, hero)] : [])),
  };
}
