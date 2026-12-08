// Server only: the user's boards as the review reads them, and the saved readings, reviews and
// solver lab state.
import { boardReviews, boards, tournaments } from "@schema";
import { and, db, eq, sql } from "void/db";
import type { Claim, ReadCard, ReviewBoard } from "./info";
import type { SavedLab } from "./lab";
import type { Odds } from "./odds";
import type { Review } from "./prompt";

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
  const key = await sha256(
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
  return { board, heroSeat, scoring, key };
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

/** Saves the reading of the auction. A review and a lab state from an earlier reading are dropped. */
export async function saveReading(
  userId: string,
  key: string,
  v: { reading: Array<ReadCard>; model: string; costUsd: number },
): Promise<void> {
  await db
    .insert(boardReviews)
    .values({ userId, boardKey: key, ...v })
    .onConflictDoUpdate({
      target: [boardReviews.userId, boardReviews.boardKey],
      set: {
        reading: v.reading,
        review: null,
        claims: null,
        odds: null,
        lab: null,
        model: v.model,
        costUsd: added(v.costUsd),
        updatedAt: now,
      },
    });
}

/**
 * Saves the review, with the odds it was written from, on the row its reading made. The lab
 * starts again from these odds.
 */
export async function saveReview(
  userId: string,
  key: string,
  v: { review: Review; claims: Array<Claim>; odds: Array<Odds>; model: string; costUsd: number },
): Promise<void> {
  await db
    .update(boardReviews)
    .set({
      review: v.review,
      claims: v.claims,
      odds: v.odds,
      lab: null,
      model: v.model,
      costUsd: added(v.costUsd),
      updatedAt: now,
    })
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
