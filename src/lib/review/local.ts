// Server only: reviews written on another computer (scripts/review.ts), of the boards of the user
// whose token it uses. It is sent what a board needs, as for computing it (backlog.ts), and what
// comes back is checked against the board like an answer of the API.
import { boardReviews, boards, reviewQuestions, tournaments } from "@schema";
import { and, db, desc, eq, like } from "void/db";
import type { ModelId } from "../claude-models";
import { tournamentName } from "../format";
import { drawFigures, numbersOf } from "./backlog";
import { isReviewable } from "./journal";
import type { Solved } from "./solved";
import { AUTO } from "./solved";
import { boardKey, findBoard, getSaved, saveReview } from "./store";
import { factsOf, readReview } from "./write";

/** The user's boards of a month ("2026-12") that can be reviewed, and what there is of each. */
export async function listToWrite(userId: string, month: string) {
  const [rows, reviews, questions] = await Promise.all([
    db
      .select({ board: boards, tournament: tournaments })
      .from(boards)
      .innerJoin(tournaments, eq(boards.tournamentId, tournaments.id))
      .where(and(eq(tournaments.userId, userId), like(tournaments.date, `${month}-%`)))
      .orderBy(desc(tournaments.date), tournaments.id, boards.boardNo),
    db
      .select({ key: boardReviews.boardKey, model: boardReviews.model })
      .from(boardReviews)
      .where(eq(boardReviews.userId, userId)),
    db
      .selectDistinct({ key: reviewQuestions.boardKey })
      .from(reviewQuestions)
      .where(eq(reviewQuestions.userId, userId)),
  ]);
  const keys = await Promise.all(rows.map((r) => boardKey(r.board, r.tournament.heroSeat)));
  const models = new Map(reviews.map((r) => [r.key, r.model]));
  const asked = new Set(questions.map((q) => q.key));
  // The same play imported twice has one review.
  const seen = new Set<string>();
  return rows.flatMap(({ board: b, tournament: t }, i) => {
    const key = keys[i];
    if (seen.has(key) || !isReviewable(b)) {
      return [];
    }
    seen.add(key);
    const model = models.get(key) ?? AUTO;
    return [
      {
        id: b.id,
        name: `${t.date} ${tournamentName(t)} ボード${b.boardNo}`,
        /** The Claude model that has written of it. */
        written: model === AUTO ? null : model,
        /** Questions were asked about that, which go with it. */
        asked: asked.has(key),
      },
    ];
  });
}

export interface LocalReview {
  model: ModelId;
  /** Claude's answer as it came. */
  text: string;
  /** The numbers it was written from. */
  solved: Solved;
}

/** Saves a review if it holds up; what is wrong with it otherwise, or null: no such board. */
export async function takeReview(
  userId: string,
  boardId: number,
  r: LocalReview,
): Promise<{ issues: Array<string> } | null> {
  const owned = await findBoard(userId, boardId);
  const found =
    owned &&
    (await numbersOf(owned, await getSaved(userId, owned.key), {
      begun: r.solved,
      mayCompute: false,
    }));
  if (!owned || !found) {
    return null;
  }
  const { info, reading, solved } = found;
  if (!solved) {
    return { issues: ["The numbers are not complete"] };
  }
  const facts = factsOf(info, owned.scoring, solved);
  const read = readReview(r.text, facts);
  if (!read.ok) {
    return { issues: read.issues };
  }
  await saveReview(userId, owned.key, {
    review: read.review,
    sheet: facts.sheet,
    reading,
    claims: info.claims,
    odds: solved.odds,
    model: r.model,
    // The app paid nothing for it.
    costUsd: 0,
  });
  await drawFigures(userId, owned, info.claims);
  return { issues: [] };
}
