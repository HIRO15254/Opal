import { boards, tournaments } from "@schema";
import { HTTPException } from "hono/http-exception";
import type { InferProps } from "void";
import { defineHandler, defineHead } from "void";
import { requireAuth } from "void/auth";
import { and, asc, db, eq } from "void/db";
import { canReview } from "../../src/lib/admin";
import { isReviewable, markBoards, ROW_COLUMNS, rowOf } from "../../src/lib/review/journal";
import type { DecisionKey } from "../../src/lib/review/prompt";
import { AUTO } from "../../src/lib/review/solved";
import { boardKey, getFigures, getSaved, listThreads } from "../../src/lib/review/store";
import { readTagging } from "../../src/lib/tags";

export type Props = InferProps<typeof loader>;

const isKey = (v: string): v is DecisionKey => /^(call|card):[1-9]\d?$/.test(v);

export const loader = defineHandler(async (c) => {
  const user = requireAuth(c, { throwRedirect: "/login" });
  const id = Number(c.req.param("id"));
  const [row] = await db
    .select({ board: boards, tournament: tournaments })
    .from(boards)
    .innerJoin(tournaments, eq(boards.tournamentId, tournaments.id))
    .where(and(eq(boards.id, id), eq(tournaments.userId, user.id)));
  if (!row) {
    throw new HTTPException(404, { message: "ボードが見つかりません" });
  }

  const { board: b, tournament: t } = row;
  const key = await boardKey(b, t.heroSeat);
  const [siblings, saved, figures] = await Promise.all([
    db
      .select(ROW_COLUMNS)
      .from(boards)
      .where(eq(boards.tournamentId, t.id))
      .orderBy(asc(boards.boardNo)),
    getSaved(user.id, key),
    getFigures(user.id, key),
  ]);
  const [marks, threads, tagging] = await Promise.all([
    markBoards(
      user.id,
      siblings.map((s) => ({
        board: s,
        heroSeat: t.heroSeat,
        knockout: t.kind === "KNOCKOUT",
      })),
    ),
    saved?.review ? listThreads(user.id, key, saved.updatedAt) : [],
    readTagging(user.id, t.id),
  ]);
  const at = c.req.query("at");

  return {
    board: b,
    tournament: {
      id: t.id,
      name: t.name,
      family: t.family,
      kind: t.kind,
      scoring: t.scoring,
      heroSeat: t.heroSeat,
      region: t.region,
      level: t.level,
      date: t.date,
    },
    /** The boards of the tournament, this one included. */
    siblings: siblings.map((s, i) => rowOf(s, marks[i])),
    tagging,
    /** The moment to open the board at: a call or a card by its number. */
    at: at !== undefined && isKey(at) ? at : null,
    view: c.req.query("view") === "replay" ? ("replay" as const) : ("review" as const),
    reviewable: isReviewable(b),
    /** The user may have Claude review the board. */
    allowed: canReview(user),
    saved: saved?.review
      ? {
          review: saved.review,
          claims: saved.claims ?? [],
          /** Of each of the user's cards that was a decision, in order. */
          odds: saved.odds,
          /** Questions need the sheet the review was written from. */
          askable: saved.sheet !== null,
          threads,
          /** Claude wrote it; otherwise it is computed. */
          written: saved.model !== AUTO,
          model: saved.model,
          costUsd: saved.costUsd,
          updatedAt: saved.updatedAt,
        }
      : null,
    /** Null until they are computed. */
    figures,
  };
});

export const head = defineHead<Props>((_c, props) => ({
  title: `ボード ${props.board.boardNo}`,
}));
