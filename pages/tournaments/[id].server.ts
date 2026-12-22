import { boardReviews, boards, matches, tournaments } from "@schema";
import { HTTPException } from "hono/http-exception";
import type { InferProps } from "void";
import { defineHandler, defineHead } from "void";
import { requireAuth } from "void/auth";
import { and, asc, avg, db, eq, isNotNull } from "void/db";
import { canReview } from "../../src/lib/admin";
import { MONTHLY_BUDGET_USD } from "../../src/lib/claude-models";
import { spentThisMonth } from "../../src/lib/claude-usage";
import { byStage } from "../../src/lib/events";
import { tournamentName } from "../../src/lib/format";
import { readTagging } from "../../src/lib/tags";
import { listTournaments } from "../../src/lib/tournament-list";
import {
  isReviewable,
  listMarks,
  markBoards,
  ROW_COLUMNS,
  rowOf,
} from "../../src/lib/review/journal";

export type Props = InferProps<typeof loader>;

export const loader = defineHandler(async (c) => {
  const user = requireAuth(c, { throwRedirect: "/login" });
  const id = Number(c.req.param("id"));
  const [t] = await db
    .select()
    .from(tournaments)
    .where(and(eq(tournaments.id, id), eq(tournaments.userId, user.id)));
  if (!t) {
    throw new HTTPException(404, { message: "トーナメントが見つかりません" });
  }

  const [ms, bs] = await Promise.all([
    db.select().from(matches).where(eq(matches.tournamentId, id)).orderBy(asc(matches.round)),
    db
      .select(ROW_COLUMNS)
      .from(boards)
      .where(eq(boards.tournamentId, id))
      .orderBy(asc(boards.boardNo)),
  ]);

  const allowed = canReview(user);
  const [marks, [cost], spent, tagging] = await Promise.all([
    markBoards(
      user.id,
      bs.map((b) => ({ board: b, heroSeat: t.heroSeat, knockout: t.kind === "KNOCKOUT" })),
    ),
    db
      .select({ perBoard: avg(boardReviews.costUsd) })
      .from(boardReviews)
      .where(and(eq(boardReviews.userId, user.id), isNotNull(boardReviews.review))),
    allowed ? spentThisMonth() : 0,
    readTagging(user.id),
  ]);

  // The parts of the event this is one of, in the order they were played.
  const parts = t.parentSourceId ? await listTournaments(user.id, t.parentSourceId) : [];
  const strips =
    parts.length > 1
      ? await listMarks(
          user.id,
          parts.map((p) => p.id),
        )
      : new Map<number, never>();

  const { userId: _u, ...tournament } = t;
  return {
    tournament,
    parts:
      parts.length > 1
        ? parts.map((p) => ({ ...p, boards: strips.get(p.id) ?? [] })).sort(byStage)
        : [],
    matches: ms,
    boards: bs.map((b, i) => rowOf(b, marks[i])),
    tagging,
    // What a batch review needs: the boards that can be reviewed and are not yet, and the budget.
    batch: allowed
      ? {
          pending: bs.flatMap((b, i) =>
            !marks[i].review && isReviewable(b)
              ? [
                  {
                    id: b.id,
                    board: {
                      boardNo: b.boardNo,
                      vulnerable: b.vulnerable,
                      deal: b.deal,
                      declarer: b.declarer,
                      contract: b.contract,
                      auction: b.auction,
                      play: b.play,
                    },
                  },
                ]
              : [],
          ),
          /** What a review has cost on average, for the estimate; null before the first one. */
          perBoardUsd: cost?.perBoard ? Number(cost.perBoard) : null,
          leftUsd: Math.max(0, MONTHLY_BUDGET_USD - spent),
        }
      : null,
  };
});

export const head = defineHead<Props>((_c, props) => ({ title: tournamentName(props.tournament) }));
