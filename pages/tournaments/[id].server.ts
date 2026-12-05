import { boards, matches, tournaments } from "@schema";
import { HTTPException } from "hono/http-exception";
import type { InferProps } from "void";
import { defineHandler, defineHead } from "void";
import { requireAuth } from "void/auth";
import { and, asc, db, eq } from "void/db";

export type Props = InferProps<typeof loader>;

export const loader = defineHandler(async (c) => {
  const user = requireAuth(c, { throwRedirect: "/login" });
  const id = Number(c.req.param("id"));
  const [t] = await db
    .select()
    .from(tournaments)
    .where(and(eq(tournaments.id, id), eq(tournaments.userId, user.id)));
  if (!t) {
    throw new HTTPException(404, { message: "Tournament not found" });
  }

  const [ms, bs] = await Promise.all([
    db.select().from(matches).where(eq(matches.tournamentId, id)).orderBy(asc(matches.round)),
    db
      .select({
        id: boards.id,
        boardNo: boards.boardNo,
        status: boards.status,
        declarer: boards.declarer,
        contract: boards.contract,
        tricks: boards.tricks,
        score: boards.score,
        rawScore: boards.rawScore,
        roundNumber: boards.roundNumber,
        matchBoardNumber: boards.matchBoardNumber,
        impDelta: boards.impDelta,
        opponentContract: boards.opponentContract,
        opponentRawScore: boards.opponentRawScore,
        opponentTricks: boards.opponentTricks,
      })
      .from(boards)
      .where(eq(boards.tournamentId, id))
      .orderBy(asc(boards.boardNo)),
  ]);

  const { userId: _u, ...tournament } = t;
  return { tournament, matches: ms, boards: bs };
});

export const head = defineHead<Props>((_c, props) => ({ title: props.tournament.name }));
