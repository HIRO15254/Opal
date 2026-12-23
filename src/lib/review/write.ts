// What Claude is given to write a review and how its answer is read, the same on the server
// (run.ts) and on another computer (scripts/review.ts). Pure.
import type { Effort } from "../claude-models";
import type { BoardFacts } from "./facts";
import { buildFacts } from "./facts";
import type { Info } from "./info";
import { cardText, FUNBRIDGE_OPPONENTS, FUNBRIDGE_RULES, SAYC } from "./knowledge";
import { buildReviewSystem, JAPANESE, parseReview } from "./prompt";
import type { Solved } from "./solved";
import { keptSims } from "./solved";

// The review and the questions about it share the system prompt, and so its cache.
export const REVIEW_SYSTEM = buildReviewSystem({
  card: cardText(SAYC),
  opponents: FUNBRIDGE_OPPONENTS,
  rules: FUNBRIDGE_RULES,
  learned: [],
  language: JAPANESE,
});
export const REVIEW_EFFORT: Effort = "medium";

/** The board as Claude is told of it: `sheet` is the message, the rest checks the answer. */
export const factsOf = (info: Info, scoring: string, solved: Solved): BoardFacts =>
  buildFacts({ info, scoring, odds: solved.odds, sims: keptSims(solved.sims) });

export const readReview = (text: string, facts: BoardFacts) => parseReview(text, facts, SAYC.rules);
