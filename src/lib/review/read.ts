// The agent's reading of an auction: what each call shows under the system card of the caller's
// side, as claims a program can check. It sees the calls only, never a hand, so one reading serves
// every board with the same auction, seat and systems. Pure; used by the server.
import { z } from "zod";
import type { Seat } from "../bridge";
import { sameSide } from "../bridge";
import type { SystemBlock } from "../claude";
import type { FactCall, ReadCard } from "./info";
import { readAnswer } from "./prompt";

const SHARED = `You read a bridge auction for a reviewer. For each call, say what it shows about the caller's hand under the system card of the caller's side, as claims a program can check: the SYSTEM CARD for the user and partner, the OPPONENTS' SYSTEM CARD for the two opponents. You see the calls only.

OUTPUT
One JSON object and nothing else (no code fence):
{"cards": [{"call": <call number>, "shows": {...}, "certainty": "agreed" | "inferred", "note": string}]}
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
- Every card shows something: never write a card whose "shows" is empty. Leave a call out only when it shows nothing checkable, such as a pass forced by the auction, or when its meaning is not covered by the system card and you cannot infer it.
- note: the rule in a few words, in Japanese, e.g. "1NTリビッド: ミニマムのバランス型、見せる4枚メジャーなし".`;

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
});

/** Checks the agent's cards: each belongs to a call of this auction and its ranges make sense. */
export function parseRead(
  text: string,
  calls: Array<Pick<FactCall, "n">>,
): { ok: true; cards: Array<ReadCard> } | { ok: false; issues: Array<string> } {
  const parsed = readAnswer(text, Output);
  if (!parsed.ok) {
    return parsed;
  }
  const issues = parsed.data.cards.flatMap((c) => {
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
  return issues.length > 0 ? { ok: false, issues } : { ok: true, cards: parsed.data.cards };
}
