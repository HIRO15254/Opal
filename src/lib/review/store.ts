// Server only: the user's boards as the review reads them, and what is saved of them: the reviews
// and the figures beside them.
import { boardFigures, boardReviews, boards, reviewQuestions, tournaments } from "@schema";
import { and, asc, db, eq, isNull, or, sql } from "void/db";
import { tallyOf } from "./grade";
import type { Figures } from "./figures";
import { FIGURES } from "./figures";
import type { Claim, ReadCard, ReviewBoard } from "./info";
import type { Odds } from "./odds";
import type { DecisionKey, Review, Thread } from "./prompt";
import { AUTO, ENGINE } from "./solved";

export interface OwnedBoard {
  board: ReviewBoard;
  dealer: string;
  heroSeat: string;
  scoring: string;
  /** What the review of this board is saved under: the same play gives the same key. */
  key: string;
}

async function sha256(text: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, "0")).join("");
}

/** What the review of a board is saved under: the same play from the same seat gives the same key. */
export function boardKey(board: ReviewBoard, heroSeat: string): Promise<string> {
  return sha256(
    JSON.stringify([
      board.deal,
      board.vulnerable,
      board.auction,
      board.contract,
      board.declarer,
      board.play,
      heroSeat,
    ]),
  );
}

/** The user's board; null when there is none with this id or it belongs to someone else. */
export async function findBoard(userId: string, id: number): Promise<OwnedBoard | null> {
  const [row] = await db
    .select({
      boardNo: boards.boardNo,
      vulnerable: boards.vulnerable,
      deal: boards.deal,
      declarer: boards.declarer,
      contract: boards.contract,
      auction: boards.auction,
      play: boards.play,
      dealer: boards.dealer,
      heroSeat: tournaments.heroSeat,
      scoring: tournaments.scoring,
    })
    .from(boards)
    .innerJoin(tournaments, eq(boards.tournamentId, tournaments.id))
    .where(and(eq(boards.id, id), eq(tournaments.userId, userId)));
  if (!row) {
    return null;
  }
  const { dealer, heroSeat, scoring, ...board } = row;
  return { board, dealer, heroSeat, scoring, key: await boardKey(board, heroSeat) };
}

export async function getSaved(userId: string, key: string) {
  const [row] = await db
    .select()
    .from(boardReviews)
    .where(and(eq(boardReviews.userId, userId), eq(boardReviews.boardKey, key)));
  return row ?? null;
}

const added = (costUsd: number) => sql`${boardReviews.costUsd} + ${costUsd}`;
const now = sql`(datetime('now'))`;

/** What is saved with a review, whoever wrote it. */
interface Numbers {
  review: Review;
  reading: Array<ReadCard>;
  claims: Array<Claim>;
  odds: Array<Odds>;
}

/** Saves the verdicts as computed. A review Claude wrote stays as it is. */
export async function saveCheck(userId: string, key: string, v: Numbers): Promise<void> {
  const set = { ...v, tally: tallyOf(v.review), sheet: null, model: AUTO, engine: ENGINE };
  await db
    .insert(boardReviews)
    .values({ userId, boardKey: key, costUsd: 0, ...set })
    .onConflictDoUpdate({
      target: [boardReviews.userId, boardReviews.boardKey],
      set: { ...set, updatedAt: now },
      setWhere: or(isNull(boardReviews.review), eq(boardReviews.model, AUTO)),
    });
}

/**
 * Saves Claude's review with the sheet and the odds it was written from. Questions about an earlier
 * review are dropped.
 */
export async function saveReview(
  userId: string,
  key: string,
  v: Numbers & { sheet: string; model: string; costUsd: number },
): Promise<void> {
  const { costUsd, ...rest } = v;
  const set = { ...rest, tally: tallyOf(v.review), engine: ENGINE };
  await db
    .insert(boardReviews)
    .values({ userId, boardKey: key, costUsd, ...set })
    .onConflictDoUpdate({
      target: [boardReviews.userId, boardReviews.boardKey],
      set: { ...set, costUsd: added(costUsd), updatedAt: now },
    });
  await db
    .delete(reviewQuestions)
    .where(and(eq(reviewQuestions.userId, userId), eq(reviewQuestions.boardKey, key)));
}

/** The questions about the review written at `reviewedAt`, by decision, oldest first. */
export async function listThreads(
  userId: string,
  key: string,
  reviewedAt: string,
): Promise<Array<Thread>> {
  const rows = await db
    .select()
    .from(reviewQuestions)
    .where(
      and(
        eq(reviewQuestions.userId, userId),
        eq(reviewQuestions.boardKey, key),
        eq(reviewQuestions.reviewedAt, reviewedAt),
      ),
    )
    .orderBy(asc(reviewQuestions.id));
  const threads = new Map<DecisionKey, Thread>();
  for (const r of rows) {
    const thread = threads.get(r.decision) ?? { decision: r.decision, turns: [] };
    thread.turns.push({
      question: r.question,
      answer: r.answer,
      costUsd: r.costUsd,
      at: r.createdAt,
    });
    threads.set(r.decision, thread);
  }
  return [...threads.values()];
}

/** Saves an answer to a question about the review written at `reviewedAt`, and its cost. */
export async function saveAnswer(
  userId: string,
  key: string,
  v: {
    reviewedAt: string;
    decision: DecisionKey;
    question: string;
    answer: string;
    costUsd: number;
  },
): Promise<void> {
  await db.insert(reviewQuestions).values({ userId, boardKey: key, ...v });
  await db
    .update(boardReviews)
    .set({ costUsd: added(v.costUsd) })
    .where(and(eq(boardReviews.userId, userId), eq(boardReviews.boardKey, key)));
}

export async function getFigures(userId: string, key: string) {
  const [row] = await db
    .select({
      version: boardFigures.version,
      double: boardFigures.double,
      guesses: boardFigures.guesses,
    })
    .from(boardFigures)
    .where(and(eq(boardFigures.userId, userId), eq(boardFigures.boardKey, key)));
  return row ?? null;
}

export async function saveFigures(userId: string, key: string, figures: Figures): Promise<void> {
  const set = { ...figures, version: FIGURES };
  await db
    .insert(boardFigures)
    .values({ userId, boardKey: key, ...set })
    .onConflictDoUpdate({ target: [boardFigures.userId, boardFigures.boardKey], set });
}
