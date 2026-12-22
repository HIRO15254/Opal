// Server only: the two Claude calls of a board review. Both spend the app's monthly budget and
// leave a usage record. The double dummy work is done in the browser and arrives as `cards` and
// `odds`; everything else is rebuilt here from the board in the database.
import { z } from "zod";
import type { Seat } from "../bridge";
import { contractText, nextSeat, parseContract, parsePlay, toSeat } from "../bridge";
import type { ClaudeResult, Message, SystemBlock } from "../claude";
import { callClaude, ClaudeError } from "../claude";
import type { Effort, ModelId } from "../claude-models";
import { costUsd, DEFAULT_MODEL, usdText } from "../claude-models";
import { assertBudget, recordUsage } from "../claude-usage";
import { unitOf } from "../score";
import type { DdCard } from "./dd";
import { buildFacts } from "./facts";
import type { Alternative, Claim, ReadCard, ReviewBoard } from "./info";
import { buildInfo, listCalls } from "./info";
import { cardText, FUNBRIDGE_OPPONENTS, FUNBRIDGE_RULES, SAYC } from "./knowledge";
import type { Odds } from "./odds";
import type { DecisionKey, Review, Thread } from "./prompt";
import {
  JAPANESE,
  buildQuestionPrompt,
  buildRetryPrompt,
  buildReviewSystem,
  decisionLabel,
  parseReview,
  reviewMessage,
} from "./prompt";
import { buildReadPrompt, buildReadSystem, parseRead } from "./read";
import type { Sim } from "./sim";
import type { OwnedBoard } from "./store";

export const REVIEW_MODEL: ModelId = DEFAULT_MODEL;
const MAX_ATTEMPTS = 2;
// The review and the questions about it share the system prompt, and so its cache.
const REVIEW_SYSTEM = buildReviewSystem({
  card: cardText(SAYC),
  opponents: FUNBRIDGE_OPPONENTS,
  rules: FUNBRIDGE_RULES,
  learned: [],
  language: JAPANESE,
});

const CardName = z.string().regex(/^[SHDC][2-9TJQKA]$/);
const SeatName = z.enum(["N", "E", "S", "W"]);
const Tricks = z.number().min(0).max(13);
const Chance = z.number().min(0).max(1);
// A loss in IMPs, in the net share of deals or in tricks; it can be a little below zero.
const Loss = z.number().min(-24).max(24);
const SuitName = z.enum(["S", "H", "D", "C"]);
const Holding = z.string().regex(/^[2-9TJQKA]{0,13}$/);
const Line = {
  contract: z.string().regex(/^[1-7](NT|[SHDC])(XX|X)?$/),
  declarer: SeatName,
  make: Chance,
  tricks: Tricks,
  score: z.number().min(-8000).max(8000),
};

/**
 * What the browser computed with the double dummy solver: analysePlay's and analyseOdds' results,
 * and simulate's for the calls with an alternative.
 */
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
        deals: z.number().int().min(1).max(8000),
        loose: z.number().int().min(0).max(8000),
        // Odds the lab kept from before the scoring was used have no unit.
        unit: z.enum(["imp", "mp"]).optional(),
        options: z
          .array(z.object({ card: CardName, tricks: Tricks, goal: Chance, loss: Loss, sure: Loss }))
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
                    suit: SuitName,
                    length: z.number().int().min(0).max(13),
                    chance: Chance,
                  }),
                )
                .max(4),
            }),
          )
          .max(3),
        honors: z.array(z.object({ card: CardName, seat: SeatName, chance: Chance })).max(20),
        why: z
          .object({
            against: CardName,
            when: z.union([
              z.object({ seat: SeatName, card: CardName, holds: z.boolean() }),
              z.object({
                seat: SeatName,
                suit: SuitName,
                length: z.tuple([z.number().int().min(0).max(13), z.number().int().min(0).max(13)]),
              }),
            ]),
            share: Chance,
            loss: Loss,
            otherwise: Loss,
            example: z.object({
              hands: z
                .array(
                  z.object({
                    seat: SeatName,
                    hand: z.object({ S: Holding, H: Holding, D: Holding, C: Holding }),
                  }),
                )
                .max(3),
              played: Tricks,
              best: Tricks,
            }),
          })
          .nullable()
          .optional(),
      }),
    )
    .max(52),
  sims: z
    .array(
      z.object({
        call: z.number().int().min(1).max(200),
        deals: z.number().int().min(1).max(2000),
        loose: z.number().int().min(0).max(2000),
        unit: z.enum(["imp", "mp"]),
        played: z.object(Line),
        options: z
          .array(
            z.object({
              ...Line,
              bid: z.string().regex(/^(Pass|X|XX|[1-7](NT|[SHDC]))$/),
              gain: Loss,
              sure: Loss,
            }),
          )
          .min(1)
          .max(3),
      }),
    )
    .max(3),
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
    unit: z.enum(["imp", "mp"]).optional(),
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
  messages: Array<Message>;
  check: (text: string) => Checked<T>;
}): Promise<{ value: T; costUsd: number }> {
  await assertBudget();
  const messages = [...a.messages];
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

interface Reading {
  reading: Array<ReadCard>;
  alternatives: Array<Alternative>;
}

/**
 * What each call of the auction shows under the system card of the caller's side, and the
 * contracts other calls of the user would have led to. Claude sees the calls, no hand.
 */
export async function readAuction(
  userId: string,
  board: ReviewBoard,
  hero: Seat,
): Promise<Reading & { costUsd: number }> {
  const auction = listCalls(board.auction);
  if (!auction) {
    throw new ClaudeError("このボードにはオークションの記録がありません");
  }
  const { value, costUsd: cost } = await ask({
    userId,
    effort: "low",
    system: buildReadSystem({
      card: cardText(SAYC),
      opponents: FUNBRIDGE_OPPONENTS,
      rules: FUNBRIDGE_RULES,
    }),
    messages: [
      {
        role: "user",
        content: buildReadPrompt({
          dealer: auction.dealer,
          vulnerable: board.vulnerable,
          hero,
          calls: auction.calls,
        }),
      },
    ],
    check: (text): Checked<Reading> => {
      const read = parseRead(text, auction.calls, hero);
      return read.ok
        ? { ok: true, value: { reading: read.cards, alternatives: read.alternatives } }
        : read;
    },
  });
  return { ...value, costUsd: cost };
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
 * The review of every call and card the user chose. `cards`, `odds` and `sims` come from the
 * browser: they must be about this board's play at its scoring, cover each decision's legal cards
 * and compare only the alternatives the reading named, or nothing is asked.
 */
export async function writeReview(a: {
  userId: string;
  owned: OwnedBoard;
  reading: Array<ReadCard>;
  alternatives: Array<Alternative>;
  cards: Array<DdCard>;
  odds: Array<Odds>;
  sims: Array<Sim>;
}): Promise<{ review: Review; claims: Array<Claim>; sheet: string; costUsd: number }> {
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
  const unit = unitOf(a.owned.scoring);
  const solved =
    a.cards.map((c) => c.seat + c.card).join() === playOf(board).join() &&
    a.odds.length === info.views.length &&
    info.views.every((v, i) => {
      const legal = info.cards.find((c) => c.n === v.n)?.legal ?? [];
      const { options } = a.odds[i];
      return (
        a.odds[i].unit === unit &&
        options.length === legal.length &&
        options.every((o) => legal.includes(o.card))
      );
    }) &&
    a.sims.every(
      (s) =>
        s.unit === unit &&
        info.calls[s.call - 1]?.hero &&
        s.played.contract === contractText(info.contract) &&
        s.played.declarer === info.declarer &&
        s.options.every((o) =>
          a.alternatives.some(
            (x) => x.call === s.call && x.bid === o.bid && x.declarer === o.declarer,
          ),
        ),
    );
  if (!solved) {
    throw new ClaudeError("計算結果がこのボードのプレイと一致しません。もう一度お試しください");
  }
  const facts = buildFacts({ info, scoring: a.owned.scoring, odds: a.odds, sims: a.sims });
  const { value, costUsd: cost } = await ask({
    userId: a.userId,
    effort: "medium",
    system: REVIEW_SYSTEM,
    messages: [{ role: "user", content: facts.sheet }],
    check: (text): Checked<Review> => {
      const parsed = parseReview(text, facts, SAYC.rules);
      return parsed.ok ? { ok: true, value: parsed.review } : parsed;
    },
  });
  return { review: value, claims: info.claims, sheet: facts.sheet, costUsd: cost };
}

/**
 * Claude's answer to the user's question about one decision of a review. The conversation is the
 * review as it was written: the sheet, the review, then the earlier questions on the decision.
 */
export async function answerQuestion(a: {
  userId: string;
  sheet: string;
  review: Review;
  thread: Thread | null;
  decision: DecisionKey;
  question: string;
}): Promise<{ answer: string; costUsd: number }> {
  const label = decisionLabel(a.review, a.decision);
  if (!label) {
    throw new ClaudeError("この判断はレビューにありません");
  }
  const { value, costUsd: cost } = await ask({
    userId: a.userId,
    effort: "low",
    system: REVIEW_SYSTEM,
    messages: [
      { role: "user", content: a.sheet },
      { role: "assistant", content: reviewMessage(a.review) },
      ...(a.thread?.turns ?? []).flatMap((t): Array<Message> => [
        { role: "user", content: buildQuestionPrompt(label, t.question) },
        { role: "assistant", content: t.answer },
      ]),
      { role: "user", content: buildQuestionPrompt(label, a.question) },
    ],
    check: (text): Checked<string> =>
      text.trim() ? { ok: true, value: text.trim() } : { ok: false, issues: ["output: empty"] },
  });
  return { answer: value, costUsd: cost };
}
