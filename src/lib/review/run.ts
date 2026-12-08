// Server only: the two Claude calls of a board review. Both spend the app's monthly budget and
// leave a usage record. The double dummy work is done in the browser and arrives as `cards` and
// `odds`; everything else is rebuilt here from the board in the database.
import { z } from "zod";
import type { Seat } from "../bridge";
import { nextSeat, parseContract, parsePlay, toSeat } from "../bridge";
import type { ClaudeResult, Message, SystemBlock } from "../claude";
import { callClaude, ClaudeError } from "../claude";
import type { Effort, ModelId } from "../claude-models";
import { costUsd, DEFAULT_MODEL, usdText } from "../claude-models";
import { assertBudget, recordUsage } from "../claude-usage";
import type { DdCard } from "./dd";
import { buildFacts } from "./facts";
import type { Claim, ReadCard, ReviewBoard } from "./info";
import { buildInfo, listCalls } from "./info";
import { FUNBRIDGE_OPPONENTS, FUNBRIDGE_RULES, SAYC } from "./knowledge";
import type { Odds } from "./odds";
import type { Review } from "./prompt";
import { buildRetryPrompt, buildReviewSystem, parseReview } from "./prompt";
import { buildReadPrompt, buildReadSystem, parseRead } from "./read";
import type { OwnedBoard } from "./store";

export const REVIEW_MODEL: ModelId = DEFAULT_MODEL;
const MAX_ATTEMPTS = 2;

const CardName = z.string().regex(/^[SHDC][2-9TJQKA]$/);
const SeatName = z.enum(["N", "E", "S", "W"]);
const Tricks = z.number().min(0).max(13);
const Chance = z.number().min(0).max(1);

/** What the browser computed with the double dummy solver: analysePlay's and analyseOdds' results. */
export const SOLVED = {
  cards: z
    .array(
      z.object({
        n: z.number().int().min(1).max(52),
        trick: z.number().int().min(1).max(13),
        seat: SeatName,
        card: CardName,
        before: Tricks,
        after: Tricks,
        cost: Tricks,
        legal: z.array(CardName).max(13),
        options: z.array(z.object({ card: CardName, tricks: Tricks })).max(13),
      }),
    )
    .max(52),
  odds: z
    .array(
      z.object({
        deals: z.number().int().min(1).max(2000),
        loose: z.number().int().min(0).max(2000),
        options: z
          .array(
            z.object({ card: CardName, tricks: Tricks, goal: Chance, loss: Tricks, sure: Tricks }),
          )
          .min(1)
          .max(13),
        seats: z
          .array(
            z.object({
              seat: SeatName,
              hcp: z.tuple([z.number().int().min(0).max(37), z.number().int().min(0).max(37)]),
              lengths: z
                .array(
                  z.object({
                    suit: z.enum(["S", "H", "D", "C"]),
                    length: z.number().int().min(0).max(13),
                    chance: Chance,
                  }),
                )
                .max(4),
            }),
          )
          .max(3),
        honors: z.array(z.object({ card: CardName, seat: SeatName, chance: Chance })).max(20),
      }),
    )
    .max(52),
};

const Certain = z.enum(["agreed", "inferred"]);
const Points = z.tuple([z.number().int().min(0).max(37), z.number().int().min(0).max(37)]);
const Length = z.tuple([z.number().int().min(0).max(13), z.number().int().min(0).max(13)]);
// Settings are typed in number fields that clamp only on blur, so anything sensible is kept.
const Setting = z.number().min(0).max(10_000);

/** What the solver lab keeps of a board between visits (SavedLab). */
export const SAVED_LAB = z.object({
  switched: z
    .array(z.object({ id: z.string().max(10), on: z.boolean(), certainty: Certain }))
    .max(300),
  added: z
    .array(
      z.object({
        id: z.string().max(10),
        seat: SeatName,
        certainty: Certain,
        on: z.boolean(),
        shows: z.object({
          hcp: Points.optional(),
          length: z
            .object({
              S: Length.optional(),
              H: Length.optional(),
              D: Length.optional(),
              C: Length.optional(),
            })
            .optional(),
          balanced: z.literal(true).optional(),
        }),
      }),
    )
    .max(100),
  settings: z.object({
    deals: Setting,
    agreed: Setting,
    inferred: Setting,
    fine: Setting,
    mistake: Setting,
  }),
  results: z
    .array(
      z.object({
        n: z.number().int().min(1).max(52),
        odds: SOLVED.odds.element,
        ms: z.number().min(0).nullable(),
      }),
    )
    .max(52),
});

type Checked<T> = { ok: true; value: T } | { ok: false; issues: Array<string> };

/** Asks Claude, checks the answer and retries once with the issues. Throws ClaudeError. */
async function ask<T>(a: {
  userId: string;
  effort: Effort;
  system: Array<SystemBlock>;
  prompt: string;
  check: (text: string) => Checked<T>;
}): Promise<{ value: T; costUsd: number }> {
  await assertBudget();
  const messages: Array<Message> = [{ role: "user", content: a.prompt }];
  const record = (result: ClaudeResult, ok: boolean, error: string | null) =>
    recordUsage({
      userId: a.userId,
      model: REVIEW_MODEL,
      effort: a.effort,
      usage: result.usage,
      costUsd: costUsd(REVIEW_MODEL, result.usage),
      ok,
      error,
    });

  let total = 0;
  for (let attempt = 1; ; attempt++) {
    const result = await callClaude({
      model: REVIEW_MODEL,
      effort: a.effort,
      system: a.system,
      messages,
    });
    total += costUsd(REVIEW_MODEL, result.usage);
    if (result.stopReason === "max_tokens") {
      await record(result, false, "max_tokens");
      throw new ClaudeError(`出力が上限に達しました（費用 ${usdText(total)}）`);
    }
    const checked = a.check(result.text);
    await record(result, checked.ok, checked.ok ? null : (checked.issues[0] ?? null));
    if (checked.ok) {
      return { value: checked.value, costUsd: total };
    }
    if (attempt >= MAX_ATTEMPTS) {
      throw new ClaudeError(
        `検証エラーのため保存しませんでした（費用 ${usdText(total)}）\n- ${checked.issues.slice(0, 5).join("\n- ")}`,
      );
    }
    messages.push(
      { role: "assistant", content: result.text },
      { role: "user", content: buildRetryPrompt(checked.issues) },
    );
  }
}

/**
 * What each call of the auction shows under the system card of the caller's side. Claude sees the
 * calls, no hand.
 */
export async function readAuction(
  userId: string,
  board: ReviewBoard,
  hero: Seat,
): Promise<{ reading: Array<ReadCard>; costUsd: number }> {
  const auction = listCalls(board.auction);
  if (!auction) {
    throw new ClaudeError("このボードにはオークションの記録がありません");
  }
  const { value, costUsd: cost } = await ask({
    userId,
    effort: "low",
    system: buildReadSystem({ card: SAYC, opponents: FUNBRIDGE_OPPONENTS, rules: FUNBRIDGE_RULES }),
    prompt: buildReadPrompt({
      dealer: auction.dealer,
      vulnerable: board.vulnerable,
      hero,
      calls: auction.calls,
    }),
    check: (text): Checked<Array<ReadCard>> => {
      const read = parseRead(text, auction.calls);
      return read.ok ? { ok: true, value: read.cards } : read;
    },
  });
  return { reading: value, costUsd: cost };
}

// The cards of the play in order, as "seat + card"; a trick cut short by a claim ends at its gap.
function playOf(board: ReviewBoard): Array<string> {
  const tricks = parsePlay(board.play, parseContract(board.contract)?.strain ?? null);
  return tricks.flatMap((t) => {
    const row: Array<string> = [];
    for (let k = 0; k < 4; k++) {
      const seat = nextSeat(t.leader, k);
      const card = t.cards[seat];
      if (!card) {
        break;
      }
      row.push(seat + card.suit + card.rank);
    }
    return row;
  });
}

/**
 * The review of every call and card the user chose. `cards` and `odds` come from the browser:
 * they must be about this board's play and cover each decision's legal cards, or nothing is asked.
 */
export async function writeReview(a: {
  userId: string;
  owned: OwnedBoard;
  reading: Array<ReadCard>;
  cards: Array<DdCard>;
  odds: Array<Odds>;
}): Promise<{ review: Review; claims: Array<Claim>; costUsd: number }> {
  const { board } = a.owned;
  const info = buildInfo({
    board,
    hero: toSeat(a.owned.heroSeat, "S"),
    cards: a.cards,
    read: a.reading,
  });
  if (!info) {
    throw new ClaudeError("このボードにはレビューできるコントラクトとオークションがありません");
  }
  const solved =
    a.cards.map((c) => c.seat + c.card).join() === playOf(board).join() &&
    a.odds.length === info.views.length &&
    info.views.every((v, i) => {
      const legal = info.cards.find((c) => c.n === v.n)?.legal ?? [];
      const { options } = a.odds[i];
      return options.length === legal.length && options.every((o) => legal.includes(o.card));
    });
  if (!solved) {
    throw new ClaudeError("計算結果がこのボードのプレイと一致しません。もう一度お試しください");
  }
  const facts = buildFacts({ info, scoring: a.owned.scoring, odds: a.odds });
  const { value, costUsd: cost } = await ask({
    userId: a.userId,
    effort: "medium",
    system: buildReviewSystem({
      card: SAYC,
      opponents: FUNBRIDGE_OPPONENTS,
      rules: FUNBRIDGE_RULES,
      learned: [],
      language: "Japanese",
    }),
    prompt: facts.sheet,
    check: (text): Checked<Review> => {
      const parsed = parseReview(text, facts, []);
      return parsed.ok ? { ok: true, value: parsed.review } : parsed;
    },
  });
  return { review: value, claims: info.claims, costUsd: cost };
}
