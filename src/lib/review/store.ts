// Server only: the user's boards as the review reads them, and the saved readings, reviews and
// solver lab state.
import { boardReviews, boards, reviewQuestions, tournaments } from "@schema";
import { and, asc, db, eq, sql } from "void/db";
import type { Alternative, Claim, ReadCard, ReviewBoard } from "./info";
import type { SavedLab } from "./lab";
import type { Odds } from "./odds";
import type { DecisionKey, Review, Thread } from "./prompt";

export interface OwnedBoard {
  board: ReviewBoard;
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
      heroSeat: tournaments.heroSeat,
      scoring: tournaments.scoring,
    })
    .from(boards)
    .innerJoin(tournaments, eq(boards.tournamentId, tournaments.id))
    .where(and(eq(boards.id, id), eq(tournaments.userId, userId)));
  if (!row) {
    return null;
  }
  const { heroSeat, scoring, ...board } = row;
  return { board, heroSeat, scoring, key: await boardKey(board, heroSeat) };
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

const dropQuestions = (userId: string, key: string) =>
  db
    .delete(reviewQuestions)
    .where(and(eq(reviewQuestions.userId, userId), eq(reviewQuestions.boardKey, key)));

/**
 * Saves the reading of the auction. A review, the questions about it and a lab state from an
 * earlier reading are dropped.
 */
export async function saveReading(
  userId: string,
  key: string,
  v: { reading: Array<ReadCard>; alternatives: Array<Alternative>; model: string; costUsd: number },
): Promise<void> {
  await db
    .insert(boardReviews)
    .values({ userId, boardKey: key, ...v })
    .onConflictDoUpdate({
      target: [boardReviews.userId, boardReviews.boardKey],
      set: {
        reading: v.reading,
        alternatives: v.alternatives,
        review: null,
        claims: null,
        sheet: null,
        odds: null,
        lab: null,
        model: v.model,
        costUsd: added(v.costUsd),
        updatedAt: now,
      },
    });
  await dropQuestions(userId, key);
}

/**
 * Saves the review, with the sheet and the odds it was written from, on the row its reading made.
 * The lab starts again from these odds; questions about an earlier review are dropped.
 */
export async function saveReview(
  userId: string,
  key: string,
  v: {
    review: Review;
    claims: Array<Claim>;
    sheet: string;
    odds: Array<Odds>;
    model: string;
    costUsd: number;
  },
): Promise<void> {
  await db
    .update(boardReviews)
    .set({
      review: v.review,
      claims: v.claims,
      sheet: v.sheet,
      odds: v.odds,
      lab: null,
      model: v.model,
      costUsd: added(v.costUsd),
      updatedAt: now,
    })
    .where(and(eq(boardReviews.userId, userId), eq(boardReviews.boardKey, key)));
  await dropQuestions(userId, key);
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

/**
 * Saves what the solver lab holds. `since` is the row's updatedAt when the lab was opened: a row
 * read or reviewed again since is left alone. False when nothing was saved.
 */
export async function saveLab(
  userId: string,
  key: string,
  since: string,
  lab: SavedLab,
): Promise<boolean> {
  const saved = await db
    .update(boardReviews)
    .set({ lab })
    .where(
      and(
        eq(boardReviews.userId, userId),
        eq(boardReviews.boardKey, key),
        eq(boardReviews.updatedAt, since),
      ),
    )
    .returning({ id: boardReviews.id });
  return saved.length > 0;
}
