// Server only: Claude's part of a review, the words, and its answers to questions about them. Both
// spend the app's monthly budget and leave a usage record. The numbers are computed before
// (solved.ts).
import type { ClaudeResult, Message, SystemBlock } from "../claude";
import { callClaude, ClaudeError } from "../claude";
import type { Effort, ModelId } from "../claude-models";
import { costUsd, DEFAULT_MODEL, usdText } from "../claude-models";
import { assertBudget, recordUsage } from "../claude-usage";
import { buildFacts } from "./facts";
import type { Info } from "./info";
import { cardText, FUNBRIDGE_OPPONENTS, FUNBRIDGE_RULES, SAYC } from "./knowledge";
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
import type { Solved } from "./solved";
import { keptSims } from "./solved";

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

/** Claude's words on every call and card the user chose, over what was computed. */
export async function writeReview(a: {
  userId: string;
  scoring: string;
  info: Info;
  solved: Solved;
}): Promise<{ review: Review; sheet: string; costUsd: number }> {
  const { info, solved } = a;
  const sims = keptSims(solved.sims);
  const facts = buildFacts({ info, scoring: a.scoring, odds: solved.odds, sims });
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
  return { review: value, sheet: facts.sheet, costUsd: cost };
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
